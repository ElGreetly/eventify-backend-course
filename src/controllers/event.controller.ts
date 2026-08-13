import type { RequestHandler } from "express";
import type { EventQueryInput } from "../schemas/event.schema.ts";
import type { EventService } from "../services/event.service.ts";

export class EventController {
  private eventService: EventService;

  constructor(eventService: EventService) {
    this.eventService = eventService;
  }

  findAll: RequestHandler<{}, unknown, unknown, EventQueryInput> = async (req, res) => {
    const events = await this.eventService.findAll(req.query);
    res.status(200).json(events);
  };
}
