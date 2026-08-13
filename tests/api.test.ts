import assert from "node:assert/strict";
import test from "node:test";
import app from "../src/app.ts";

async function startServer() {
  const server = app.listen(0);
  await new Promise<void>((resolve) => {
    server.once("listening", resolve);
  });

  const address = server.address();
  assert.notEqual(address, null);
  assert.notEqual(typeof address, "string");

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  };
}

async function request(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...options.headers,
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : undefined;
  return { status: response.status, body };
}

test("GET /v1/events paginates filtered events and validates query params", async () => {
  const server = await startServer();

  try {
    const firstPage = await request(server.baseUrl, "/v1/events?page=1&limit=2");
    assert.equal(firstPage.status, 200);
    assert.equal(firstPage.body.page, 1);
    assert.equal(firstPage.body.limit, 2);
    assert.equal(firstPage.body.total, 4);
    assert.deepEqual(
      firstPage.body.data.map((event) => event.id),
      ["evt-1", "evt-2"]
    );

    const emptyPage = await request(server.baseUrl, "/v1/events?page=3&limit=2");
    assert.equal(emptyPage.status, 200);
    assert.deepEqual(emptyPage.body.data, []);
    assert.equal(emptyPage.body.total, 4);

    const filtered = await request(
      server.baseUrl,
      "/v1/events?venue=Main%20Hall&from=2026-10-01T00:00:00Z&to=2026-10-31T23:59:59Z&page=1&limit=10"
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.total, 1);
    assert.deepEqual(
      filtered.body.data.map((event) => event.id),
      ["evt-3"]
    );

    const badPage = await request(server.baseUrl, "/v1/events?page=0");
    assert.equal(badPage.status, 400);

    const badLimit = await request(server.baseUrl, "/v1/events?limit=101");
    assert.equal(badLimit.status, 400);

    const nonNumericPage = await request(server.baseUrl, "/v1/events?page=abc");
    assert.equal(nonNumericPage.status, 400);
  } finally {
    await server.close();
  }
});

test("POST, GET, and DELETE /v1/bookings enforce booking rules", async () => {
  const server = await startServer();

  try {
    const created = await request(server.baseUrl, "/v1/bookings", {
      method: "POST",
      headers: { "x-user-id": "booking-flow-user" },
      body: JSON.stringify({ eventId: "evt-1" }),
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.userId, "booking-flow-user");
    assert.equal(created.body.eventId, "evt-1");
    assert.equal(created.body.status, "CONFIRMED");

    const fetched = await request(server.baseUrl, `/v1/bookings/${created.body.id}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.status, "CONFIRMED");

    const deleted = await request(server.baseUrl, `/v1/bookings/${created.body.id}`, {
      method: "DELETE",
    });
    assert.equal(deleted.status, 204);

    const cancelled = await request(server.baseUrl, `/v1/bookings/${created.body.id}`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, "CANCELLED");

    const unknownEvent = await request(server.baseUrl, "/v1/bookings", {
      method: "POST",
      body: JSON.stringify({ eventId: "missing-event" }),
    });
    assert.equal(unknownEvent.status, 404);

    const firstDuplicate = await request(server.baseUrl, "/v1/bookings", {
      method: "POST",
      headers: { "x-user-id": "duplicate-user" },
      body: JSON.stringify({ eventId: "evt-2" }),
    });
    assert.equal(firstDuplicate.status, 201);

    const duplicate = await request(server.baseUrl, "/v1/bookings", {
      method: "POST",
      headers: { "x-user-id": "duplicate-user" },
      body: JSON.stringify({ eventId: "evt-2" }),
    });
    assert.equal(duplicate.status, 409);

    for (let index = 0; index < 25; index += 1) {
      const booking = await request(server.baseUrl, "/v1/bookings", {
        method: "POST",
        headers: { "x-user-id": `capacity-user-${index}` },
        body: JSON.stringify({ eventId: "evt-3" }),
      });
      assert.equal(booking.status, 201);
    }

    const fullEvent = await request(server.baseUrl, "/v1/bookings", {
      method: "POST",
      headers: { "x-user-id": "capacity-user-overflow" },
      body: JSON.stringify({ eventId: "evt-3" }),
    });
    assert.equal(fullEvent.status, 409);
  } finally {
    await server.close();
  }
});
