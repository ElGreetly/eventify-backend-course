import { Router } from "express";
import { VenueService } from "../services/venue.service.ts";
import { VenueController } from "../controllers/venue.controller.ts";
import { validate, validateQuery } from "../middleware/validate.ts";
import { createVenueSchema, updateVenueSchema, venueQuerySchema } from "../schemas/venue.schema.ts";

const router = Router();
const service = new VenueService();
const controller = new VenueController(service);

router.post("/", validate(createVenueSchema), controller.create);
router.get("/", validateQuery(venueQuerySchema), controller.findAll);
router.get("/:id", controller.findById);
router.patch("/:id", validate(updateVenueSchema), controller.update);
router.delete("/:id", controller.delete);

export default router;
