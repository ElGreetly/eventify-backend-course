export type EventRecord = {
  id: string;
  title: string;
  capacity: number;
  organizerId: string;
};

type CacheMetrics = {
  hits: number;
  misses: number;
  lastLoggedAt: number;
  lookedUp: number;
};

const events = new Map<string, EventRecord>([
  ['event-1', { id: 'event-1', title: 'Workshop: Secure APIs', capacity: 50, organizerId: 'user-organizer-1' }],
]);

const cacheMetrics: CacheMetrics = {
  hits: 0,
  misses: 0,
  lastLoggedAt: Date.now(),
  lookedUp: 0,
};

function logCacheMetrics(): void {
  const total = cacheMetrics.hits + cacheMetrics.misses;
  const ratio = total === 0 ? 0 : Number((cacheMetrics.hits / total).toFixed(4));
  console.log(JSON.stringify({ hits: cacheMetrics.hits, misses: cacheMetrics.misses, ratio }));
  cacheMetrics.hits = 0;
  cacheMetrics.misses = 0;
  cacheMetrics.lookedUp = 0;
  cacheMetrics.lastLoggedAt = Date.now();
}

function maybeLogMetrics(): void {
  if (cacheMetrics.lookedUp >= 100 || Date.now() - cacheMetrics.lastLoggedAt >= 60_000) {
    logCacheMetrics();
  }
}

export function seedEvents(seed: EventRecord[]): void {
  for (const event of seed) {
    events.set(event.id, event);
  }
}

export function getEvent(eventId: string): EventRecord | undefined {
  cacheMetrics.lookedUp += 1;

  const event = events.get(eventId);
  if (event === undefined) {
    cacheMetrics.misses += 1;
    maybeLogMetrics();
    return undefined;
  }

  cacheMetrics.hits += 1;
  maybeLogMetrics();
  return event;
}

export function listEvents(): EventRecord[] {
  cacheMetrics.lookedUp += 1;
  const list = Array.from(events.values());

  if (list.length === 0) {
    cacheMetrics.misses += 1;
    maybeLogMetrics();
    return [];
  }

  cacheMetrics.hits += 1;
  maybeLogMetrics();
  return list;
}

export function upsertEvent(event: EventRecord): EventRecord {
  events.set(event.id, event);
  return event;
}

export function removeEvent(eventId: string): boolean {
  return events.delete(eventId);
}
