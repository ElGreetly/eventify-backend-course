import type { RequestHandler } from "express";
import type { CreateVenueInput, UpdateVenueInput, VenueQueryInput } from "../schemas/venue.schema.js";
import type { VenueService } from "../services/venue.service.js";

type VenueIdParams = { id: string };

export class VenueController {
  private venueService: VenueService;

  constructor(venueService: VenueService) {
    this.venueService = venueService;
  }

  create: RequestHandler<{}, unknown, CreateVenueInput> = (req, res) => {
    const venue = this.venueService.create(req.body);
    res.status(201).json(venue);
  };

  findAll: RequestHandler<{}, unknown, unknown, VenueQueryInput> = (req, res) => {
    const venues = this.venueService.findAll(req.query);
    res.status(200).json(venues);
  };

  findById: RequestHandler<VenueIdParams> = (req, res) => {
    const venue = this.venueService.findById(req.params.id);
    res.status(200).json(venue);
  };

  update: RequestHandler<VenueIdParams, unknown, UpdateVenueInput> = (req, res) => {
    const venue = this.venueService.update(req.params.id, req.body);
    res.status(200).json(venue);
  };

  delete: RequestHandler<VenueIdParams> = (req, res) => {
    this.venueService.delete(req.params.id);
    res.status(204).send();
  };
}
