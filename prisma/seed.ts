import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

async function main() {
  console.log("🌱 Seeding database...");

  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();

  const organizer = await prisma.user.create({
    data: {
      email: "organizer@example.com",
      role: "ORGANIZER",
    },
  });

  const usersData = Array.from({ length: 20 }, (_, i) => ({
    email: `user${i + 1}@example.com`,
    role: "ATTENDEE" as const,
  }));
  await prisma.user.createMany({ data: usersData });

  const event = await prisma.event.create({
    data: {
      title: "Tech Conference 2026",
      venue: "Main Hall",
      startsAt: new Date(Date.now() + 86400000),
      capacity: 5,
      priceCents: 1000,
      organizerId: organizer.id,
    },
  });

  console.log(`✅ Database seeded successfully! Event ID: ${event.id}`);
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });