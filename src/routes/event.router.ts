import { Router } from "express";
import { EventController } from "../controllers/event.controller.ts";
import { validateQuery } from "../middleware/validate.ts";
import { eventQuerySchema } from "../schemas/event.schema.ts";
import type { EventService } from "../services/event.service.ts";

export const createEventRouter = (eventService: EventService) => {
  const router = Router();
  const controller = new EventController(eventService);

  router.get("/", validateQuery(eventQuerySchema), controller.findAll);

  return router;
};
