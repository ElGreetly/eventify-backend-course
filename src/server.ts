import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import {
  cancelBookingAndQueuePromotion,
  createBookingForEvent,
  getBookingById,
  type Booking,
  type Event,
  seedBookingState,
} from './bookings/create-booking.skeleton.js';
import { getEvent, listEvents, removeEvent, upsertEvent } from './events/events.service.js';
import { bookingRateLimiter, loginRateLimiter } from './infra/rate-limiter.js';
import { startWorkers } from './worker.js';

export type Role = 'ATTENDEE' | 'ORGANIZER' | 'ADMIN';

type User = {
  id: string;
  email: string;
  passwordHash: string;
  role: Role;
};

type AuthenticatedIncomingMessage = IncomingMessage & {
  user?: User;
};

const users: User[] = [
  { id: 'user-organizer-1', email: 'organizer-one@eventify.test', passwordHash: 'organizer-1', role: 'ORGANIZER' },
  { id: 'user-organizer-2', email: 'organizer-two@eventify.test', passwordHash: 'organizer-2', role: 'ORGANIZER' },
  { id: 'user-admin-1', email: 'admin@eventify.test', passwordHash: 'admin-1', role: 'ADMIN' },
  { id: 'user-attendee-1', email: 'attendee@eventify.test', passwordHash: 'attendee-1', role: 'ATTENDEE' },
];

const accessTokens = new Map<string, User>();

const initialEvents: Event[] = [
  { id: 'event-1', title: 'Workshop: Secure APIs', capacity: 1, organizerId: 'user-organizer-1' },
  { id: 'event-2', title: 'Leadership Roundtable', capacity: 2, organizerId: 'user-organizer-2' },
];

const initialBookings: Booking[] = [
  { id: 'booking-1', eventId: 'event-1', userId: 'user-attendee-1', status: 'CONFIRMED', createdAt: new Date().toISOString() },
];

seedBookingState(initialEvents, initialBookings);

void startWorkers();

function sendJson(response: ServerResponse, statusCode: number, payload: Record<string, unknown>): void {
  response.writeHead(statusCode, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  if (rawBody.trim() === '') {
    return {};
  }

  return JSON.parse(rawBody) as Record<string, unknown>;
}

function parseBearerToken(header: string | undefined): string | null {
  if (header === undefined || header.trim() === '') {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (match === null || match[1] === undefined) {
    return null;
  }

  return match[1];
}

function requireAuth(req: AuthenticatedIncomingMessage, response: ServerResponse, next: () => void): void {
  const token = parseBearerToken(req.headers.authorization);
  if (token === null) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  const user = accessTokens.get(token);
  if (user === undefined) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  req.user = user;
  next();
}

function requireRole(allowedRoles: Role[]) {
  return (req: AuthenticatedIncomingMessage, response: ServerResponse, next: () => void): void => {
    const user = req.user;
    if (user === undefined) {
      sendJson(response, 401, { error: 'Unauthorized' });
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      sendJson(response, 403, { error: 'Forbidden' });
      return;
    }

    next();
  };
}

function requireEventOwnership(req: AuthenticatedIncomingMessage, response: ServerResponse, next: () => void): void {
  const user = req.user;
  if (user === undefined) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  const eventId = url.pathname.split('/').at(-1);
  if (eventId === undefined) {
    sendJson(response, 400, { error: 'Bad Request' });
    return;
  }

  const event = getEvent(eventId);
  if (event === undefined) {
    sendJson(response, 404, { error: 'Not Found' });
    return;
  }

  if (user.role !== 'ADMIN' && event.organizerId !== user.id) {
    sendJson(response, 403, { error: 'Forbidden' });
    return;
  }

  next();
}

function getClientIp(request: IncomingMessage): string {
  const forwardedFor = request.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim() !== '') {
    return forwardedFor.split(',')[0]?.trim() ?? 'unknown-ip';
  }

  if (typeof forwardedFor === 'string') {
    return forwardedFor.trim();
  }

  return request.socket.remoteAddress ?? 'unknown-ip';
}

async function handleLogin(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readJsonBody(request);
  const email = typeof body.email === 'string' ? body.email : '';
  const password = typeof body.password === 'string' ? body.password : '';

  const user = users.find((candidate) => candidate.email === email && candidate.passwordHash === password);
  if (user === undefined) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  const rateLimit = await loginRateLimiter.allow(`login:${getClientIp(request)}`, 5, 60_000);
  if (!rateLimit.allowed) {
    sendJson(response, 429, { error: 'Too Many Requests' });
    return;
  }

  const token = `access-${randomUUID()}`;
  accessTokens.set(token, user);

  sendJson(response, 200, {
    accessToken: token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
    },
  });
}

async function handleCreateEvent(request: AuthenticatedIncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readJsonBody(request);
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const capacity = typeof body.capacity === 'number' ? body.capacity : Number.NaN;

  if (title === '' || Number.isNaN(capacity) || capacity <= 0) {
    sendJson(response, 400, { error: 'Bad Request' });
    return;
  }

  const user = request.user;
  if (user === undefined) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  const event: Event = {
    id: `event-${randomUUID()}`,
    title,
    capacity,
    organizerId: user.id,
  };

  upsertEvent({ ...event });
  sendJson(response, 201, { event });
}

async function handleUpdateEvent(request: AuthenticatedIncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const eventId = url.pathname.split('/').filter(Boolean).at(-1);
  if (eventId === undefined) {
    sendJson(response, 400, { error: 'Bad Request' });
    return;
  }

  const body = await readJsonBody(request);
  const existing = getEvent(eventId);
  if (existing === undefined) {
    sendJson(response, 404, { error: 'Not Found' });
    return;
  }

  const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
  const capacity = typeof body.capacity === 'number' ? body.capacity : existing.capacity;

  const updated = upsertEvent({ id: existing.id, title, capacity, organizerId: existing.organizerId });
  sendJson(response, 200, { event: updated });
}

async function handleDeleteEvent(request: AuthenticatedIncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const eventId = url.pathname.split('/').filter(Boolean).at(-1);
  if (eventId === undefined) {
    sendJson(response, 400, { error: 'Bad Request' });
    return;
  }

  const removed = removeEvent(eventId);
  if (!removed) {
    sendJson(response, 404, { error: 'Not Found' });
    return;
  }

  sendJson(response, 200, { deleted: true, eventId });
}

async function handleCreateBooking(request: AuthenticatedIncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readJsonBody(request);
  const eventId = typeof body.eventId === 'string' ? body.eventId : '';
  const user = request.user;

  if (user === undefined) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  const rateLimit = await bookingRateLimiter.allow(`booking:${user.id}`, 10, 60_000);
  if (!rateLimit.allowed) {
    sendJson(response, 429, { error: 'Too Many Requests' });
    return;
  }

  try {
    const booking = createBookingForEvent(eventId, user.id);
    sendJson(response, 201, { booking });
  } catch {
    sendJson(response, 404, { error: 'Not Found' });
  }
}

async function handleDeleteBooking(request: AuthenticatedIncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const bookingId = url.pathname.split('/').filter(Boolean).at(-1);
  if (bookingId === undefined) {
    sendJson(response, 400, { error: 'Bad Request' });
    return;
  }

  const user = request.user;
  if (user === undefined) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  const booking = getBookingById(bookingId);
  if (booking === undefined) {
    sendJson(response, 404, { error: 'Not Found' });
    return;
  }

  if (booking.userId !== user.id) {
    sendJson(response, 403, { error: 'Forbidden' });
    return;
  }

  const result = await cancelBookingAndQueuePromotion(bookingId);
  if (!result.cancelled) {
    sendJson(response, 200, { deleted: true, bookingId, status: booking.status });
    return;
  }

  sendJson(response, 200, { deleted: true, bookingId, eventId: result.eventId });
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');

  if (url.pathname === '/health') {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/v1/auth/login' && request.method === 'POST') {
    await handleLogin(request, response);
    return;
  }

  if (request.method === 'GET' && url.pathname === '/v1/events') {
    sendJson(response, 200, { events: listEvents() });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/v1/events') {
    requireAuth(request as AuthenticatedIncomingMessage, response, () => {
      requireRole(['ORGANIZER', 'ADMIN'])(request as AuthenticatedIncomingMessage, response, () => {
        void handleCreateEvent(request as AuthenticatedIncomingMessage, response);
      });
    });
    return;
  }

  if (request.method === 'PATCH' && /^\/v1\/events\/.+/.test(url.pathname)) {
    requireAuth(request as AuthenticatedIncomingMessage, response, () => {
      requireEventOwnership(request as AuthenticatedIncomingMessage, response, () => {
        void handleUpdateEvent(request as AuthenticatedIncomingMessage, response);
      });
    });
    return;
  }

  if (request.method === 'DELETE' && /^\/v1\/events\/.+/.test(url.pathname)) {
    requireAuth(request as AuthenticatedIncomingMessage, response, () => {
      requireEventOwnership(request as AuthenticatedIncomingMessage, response, () => {
        void handleDeleteEvent(request as AuthenticatedIncomingMessage, response);
      });
    });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/v1/bookings') {
    requireAuth(request as AuthenticatedIncomingMessage, response, () => {
      void handleCreateBooking(request as AuthenticatedIncomingMessage, response);
    });
    return;
  }

  if (request.method === 'DELETE' && /^\/v1\/bookings\/.+/.test(url.pathname)) {
    requireAuth(request as AuthenticatedIncomingMessage, response, () => {
      void handleDeleteBooking(request as AuthenticatedIncomingMessage, response);
    });
    return;
  }

  sendJson(response, 404, { error: 'Not Found' });
});

const port = Number.parseInt(process.env.PORT ?? '3000', 10);
server.listen(port, () => {
  console.log(`Eventify server listening on http://localhost:${port}`);
});
