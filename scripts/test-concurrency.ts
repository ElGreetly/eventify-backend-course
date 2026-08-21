import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

async function runTest() {
  const event = await prisma.event.findFirst();

  if (!event) {
    console.log("❌ No events found in DB. Please run seed script first.");
    return;
  }

  const users = await prisma.user.findMany({ take: 20 });
  if (users.length < 20) {
    console.log(`⚠️ Warning: Only ${users.length} users found in DB.`);
  }

  console.log(
    `🚀 Starting 20 concurrent booking requests for Event: "${event.title}" (Capacity: ${event.capacity})...\n`
  );

  const ENDPOINT = "http://127.0.0.1:3000/bookings";

  const requests = Array.from({ length: 20 }, (_, i) => {
    const userId =
      users[i % users.length]?.id ||
      `00000000-0000-0000-0000-0000000000${(i + 1).toString().padStart(2, "0")}`;

    return fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, eventId: event.id }),
    })
      .then(async (res) => ({
        status: res.status,
        data: await res.json().catch(() => ({})),
      }))
      .catch((err) => ({ status: 500, data: { error: err.message } }));
  });

  const results = await Promise.all(requests);

  console.log("📌 Sample Responses:");
  results.slice(0, 3).forEach((r, idx) => {
    console.log(`Req ${idx + 1}: Status ${r.status}`, r.data);
  });

  const succeeded = results.filter((r) => r.status === 201 || r.status === 200).length;
  const failed = results.filter((r) => r.status !== 201 && r.status !== 200).length;

  console.log(`\n✅ Successful bookings: ${succeeded}`);
  console.log(`❌ Rejected / Failed requests: ${failed}`);

  await prisma.$disconnect();
}

runTest();