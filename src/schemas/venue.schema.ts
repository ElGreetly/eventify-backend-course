import { z } from "zod";

export const createVenueSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  address: z.string().trim().min(1, "Address is required"),
  capacity: z.number().int().positive("Capacity must be positive"),
  contactEmail: z.string().email("Invalid email format"),
});

export const updateVenueSchema = createVenueSchema.partial();

export const venueQuerySchema = z.object({
  limit: z.coerce.number().int().positive().optional(),
});

export type CreateVenueInput = z.infer<typeof createVenueSchema>;
export type UpdateVenueInput = z.infer<typeof updateVenueSchema>;
export type VenueQueryInput = z.infer<typeof venueQuerySchema>;