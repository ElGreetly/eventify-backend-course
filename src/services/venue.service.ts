import { randomUUID } from "node:crypto";
import type { CreateVenueInput, UpdateVenueInput, VenueQueryInput } from "../schemas/venue.schema.ts";
import { HttpError } from "../errors/http-error.ts";

export interface Venue {
  id: string;
  name: string;
  address: string;
  capacity: number;
  contactEmail: string;
  createdAt: string;
}

export class VenueService {
  private venues = new Map<string, Venue>();

  create(input: CreateVenueInput): Venue {
    const exists = Array.from(this.venues.values()).some(
      (v) => v.name.toLowerCase() === input.name.toLowerCase()
    );
    if (exists) {
      throw new HttpError(409, `Venue with name '${input.name}' already exists`);
    }

    const venue: Venue = {
      id: randomUUID(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.venues.set(venue.id, venue);
    return venue;
  }

  findAll(query: VenueQueryInput): Venue[] {
    const list = Array.from(this.venues.values());
    return query.limit ? list.slice(0, query.limit) : list;
  }

  findById(id: string): Venue {
    const venue = this.venues.get(id);
    if (!venue) throw new HttpError(404, `Venue with ID '${id}' not found`);
    return venue;
  }

  update(id: string, input: UpdateVenueInput): Venue {
    const existing = this.findById(id);
    const newName = input.name;

    if (newName && newName.toLowerCase() !== existing.name.toLowerCase()) {
      const exists = Array.from(this.venues.values()).some(
        (v) => v.id !== id && v.name.toLowerCase() === newName.toLowerCase()
      );
      if (exists) throw new HttpError(409, `Venue with name '${newName}' already exists`);
    }
    const updated: Venue = { ...existing, ...input };
    this.venues.set(id, updated);
    return updated;
  }

  delete(id: string): void {
    const existing = this.findById(id);
    this.venues.delete(existing.id);
  }
}
