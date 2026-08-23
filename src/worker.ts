import { queueBackend } from './infra/queue-backend.js';
import { findOldestWaitlistedBooking, promoteOldestWaitlistedIfCapacityAvailable } from './bookings/create-booking.skeleton.js';

export type WaitlistPromotionJob = {
  eventId: string;
};

export type EmailQueueJob = {
  bookingId: string;
};

const processedWaitlistPromotions = new Set<string>();

export async function startWorkers(): Promise<void> {
  await queueBackend.process<WaitlistPromotionJob>('waitlist-promote', async (payload: WaitlistPromotionJob): Promise<void> => {
    const eventId = payload.eventId;
    if (eventId === undefined || eventId === '') {
      return;
    }

    const oldestWaitlisted = findOldestWaitlistedBooking(eventId);
    if (oldestWaitlisted === undefined || oldestWaitlisted.status !== 'WAITLISTED') {
      return;
    }

    const promotionKey = `${eventId}:${oldestWaitlisted.id}`;
    if (processedWaitlistPromotions.has(promotionKey)) {
      return;
    }

    const promoted = promoteOldestWaitlistedIfCapacityAvailable(eventId);
    if (promoted === undefined) {
      return;
    }

    processedWaitlistPromotions.add(promotionKey);
    await queueBackend.enqueue('emailQueue', { bookingId: promoted.id });
  });

  await queueBackend.process<EmailQueueJob>('emailQueue', async (payload: EmailQueueJob): Promise<void> => {
    if (payload.bookingId === undefined || payload.bookingId === '') {
      return;
    }

    console.log(JSON.stringify({ type: 'emailQueue', bookingId: payload.bookingId, sentAt: new Date().toISOString() }));
  });
}

export function resetPromotionTracker(): void {
  processedWaitlistPromotions.clear();
}
