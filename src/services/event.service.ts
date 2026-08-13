import fs from "node:fs/promises";
import path from "node:path";
import type { Event } from "../domain.ts";
import { findById } from "../domain.ts";
import { HttpError } from "../errors/http-error.ts";
import type { EventQueryInput } from "../schemas/event.schema.ts";

export interface PaginatedEvents {
  data: Event[];
  page: number;
  limit: number;
  total: number;
}

export class EventService {
  private cachedEvents: Event[] | null = null;
  private dataPath: string;

  constructor(dataPath = path.resolve("data/events.json")) {
    this.dataPath = dataPath;
  }

  async findAll(query: EventQueryInput): Promise<PaginatedEvents> {
    const events = await this.getEvents();
    const filtered = this.filterEvents(events, query);
    const start = (query.page - 1) * query.limit;
    const end = start + query.limit;

    return {
      data: filtered.slice(start, end),
      page: query.page,
      limit: query.limit,
      total: filtered.length,
    };
  }

  async findById(id: string): Promise<Event> {
    const event = findById(await this.getEvents(), id);
    if (!event) {
      throw new HttpError(404, `Event with ID '${id}' not found`);
    }
    return event;
  }

  private async getEvents(): Promise<Event[]> {
    if (this.cachedEvents) {
      return this.cachedEvents;
    }

    const rawData = await fs.readFile(this.dataPath, "utf-8");
    const events: Event[] = JSON.parse(rawData);
    this.cachedEvents = events;
    return events;
  }

  private filterEvents(events: Event[], query: EventQueryInput): Event[] {
    const fromTime = query.from ? Date.parse(query.from) : undefined;
    const toTime = query.to ? Date.parse(query.to) : undefined;

    return events.filter((event) => {
      if (query.venue !== undefined && event.venue !== query.venue) {
        return false;
      }

      const startsAtTime = Date.parse(event.startsAt);
      if (fromTime !== undefined && startsAtTime < fromTime) {
        return false;
      }
      if (toTime !== undefined && startsAtTime > toTime) {
        return false;
      }

      return true;
    });
  }
}
