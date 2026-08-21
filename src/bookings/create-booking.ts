import { Prisma, BookingStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { HttpError } from "../errors/http-error.js";

export interface CreateBookingInput {
  userId: string;
  eventId: string;
}

export async function createBookingTx(input: CreateBookingInput) {
  const { userId, eventId } = input;

  try {
    return await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const events = await tx.$queryRaw<{ capacity: number }[]>`
          SELECT capacity FROM "Event" WHERE id = ${eventId} FOR UPDATE
        `;

        if (!events || events.length === 0) {
          throw new HttpError(404, "Event not found");
        }

        const capacity = events[0].capacity;

        const confirmedCount = await tx.booking.count({
          where: {
            eventId,
            status: BookingStatus.CONFIRMED,
          },
        });

        if (confirmedCount >= capacity) {
          throw new HttpError(409, "Event is at capacity");
        }

        const existingBooking = await tx.booking.findUnique({
          where: {
            userId_eventId: { userId, eventId },
          },
        });

        if (existingBooking) {
          if (existingBooking.status === BookingStatus.CANCELLED) {
            return await tx.booking.update({
              where: { id: existingBooking.id },
              data: { status: BookingStatus.CONFIRMED },
            });
          }

          if (existingBooking.status === BookingStatus.CONFIRMED) {
            throw new HttpError(409, "User already has a confirmed booking for this event");
          }

          if (existingBooking.status === BookingStatus.WAITLISTED) {
            return existingBooking;
          }
        }

        return await tx.booking.create({
          data: {
            userId,
            eventId,
            status: BookingStatus.CONFIRMED,
          },
        });
      },
      {
        maxWait: 10000,
        timeout: 15000,
      }
    );
  } catch (error: any) {
    if (error instanceof HttpError) {
      throw error;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new HttpError(409, "User already has a booking for this event");
    }
    throw error;
  }
}