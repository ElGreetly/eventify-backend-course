import { queueBackend } from '../infra/queue-backend.js';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED' | 'WAITLISTED';

export type Booking = {
  id: string;
  eventId: string;
  userId: string;
  status: BookingStatus;
  createdAt: string;
};

export type Event = {
  id: string;
  title: string;
  capacity: number;
  organizerId: string;
};

const events = new Map<string, Event>([
  ['event-1', { id: 'event-1', title: 'Workshop: Secure APIs', capacity: 1, organizerId: 'user-organizer-1' }],
]);

const bookings = new Map<string, Booking>([
  ['booking-1', { id: 'booking-1', eventId: 'event-1', userId: 'user-attendee-1', status: 'CONFIRMED', createdAt: new Date().toISOString() }],
]);

export function seedBookingState(nextEvents: Event[], nextBookings: Booking[]): void {
  events.clear();
  bookings.clear();

  for (const event of nextEvents) {
    events.set(event.id, event);
  }

  for (const booking of nextBookings) {
    bookings.set(booking.id, booking);
  }
}

export function getEventById(eventId: string): Event | undefined {
  return events.get(eventId);
}

export function getBookingsByEvent(eventId: string): Booking[] {
  return Array.from(bookings.values()).filter((booking) => booking.eventId === eventId);
}

export function getBookingById(bookingId: string): Booking | undefined {
  return bookings.get(bookingId);
}

export function countConfirmedBookings(eventId: string): number {
  return getBookingsByEvent(eventId).filter((booking) => booking.status === 'CONFIRMED').length;
}

export function findOldestWaitlistedBooking(eventId: string): Booking | undefined {
  return [...getBookingsByEvent(eventId)]
    .filter((booking) => booking.status === 'WAITLISTED')
    .sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime())[0];
}

export function createBookingForEvent(eventId: string, userId: string): Booking {
  const event = getEventById(eventId);

  if (event === undefined) {
    throw new Error('Event not found');
  }

  const confirmedCount = countConfirmedBookings(eventId);
  const status: BookingStatus = confirmedCount < event.capacity ? 'CONFIRMED' : 'WAITLISTED';

  const booking: Booking = {
    id: `booking-${Math.random().toString(36).slice(2, 10)}`,
    eventId,
    userId,
    status,
    createdAt: new Date().toISOString(),
  };

  bookings.set(booking.id, booking);
  return booking;
}

export async function cancelBookingAndQueuePromotion(bookingId: string): Promise<{ cancelled: boolean; eventId: string | null }> {
  const booking = getBookingById(bookingId);

  if (booking === undefined || booking.status !== 'CONFIRMED') {
    return { cancelled: false, eventId: null };
  }

  booking.status = 'CANCELLED';
  await queueBackend.enqueue('waitlist-promote', { eventId: booking.eventId });

  return { cancelled: true, eventId: booking.eventId };
}

export function promoteOldestWaitlistedIfCapacityAvailable(eventId: string): Booking | undefined {
  const event = getEventById(eventId);

  if (event === undefined) {
    return undefined;
  }

  if (countConfirmedBookings(eventId) >= event.capacity) {
    const oldestWaitlisted = findOldestWaitlistedBooking(eventId);
    if (oldestWaitlisted === undefined) {
      return undefined;
    }

    oldestWaitlisted.status = 'CONFIRMED';
    return oldestWaitlisted;
  }

  return undefined;
}
