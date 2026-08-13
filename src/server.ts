import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import type { Event } from "./domain.ts";
import { findById } from "./domain.ts";

const PORT = process.env.PORT || 3000;
const DATA_PATH = path.resolve("data/events.json");

let cachedEvents: Event[] | null = null;

async function getEvents(): Promise<Event[]> {
  if (cachedEvents) return cachedEvents;

  try {
    const rawData = await fs.readFile(DATA_PATH, "utf-8");
    const events: Event[] = JSON.parse(rawData);
    cachedEvents = events;
    return events;
  } catch (err) {
    console.error("Failed to read events data:", err);
    throw new Error("Failed to load events data");
  }
}

function sendJSON(
  res: http.ServerResponse,
  statusCode: number,
  payload: unknown
) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const method = req.method;
  const url = req.url || "/";

  const pathSegments = url.split("/").filter(Boolean);

  try {
    // GET /health
    if (method === "GET" && url === "/health") {
      return sendJSON(res, 200, {
        status: "ok",
        uptime: process.uptime(),
      });
    }

    // GET /events
    if (method === "GET" && pathSegments.length === 1 && pathSegments[0] === "events") {
      const events = await getEvents();
      return sendJSON(res, 200, events);
    }

    // GET /events/:id
    if (method === "GET" && pathSegments.length === 2 && pathSegments[0] === "events") {
      const eventId = pathSegments[1];
      if (!eventId) {
        return sendJSON(res, 404, { error: "Event not found" });
      }

      const events = await getEvents();
      const event = findById(events, eventId);

      if (!event) {
        return sendJSON(res, 404, { error: "Event not found" });
      }

      return sendJSON(res, 200, event);
    }

    return sendJSON(res, 404, { error: "Not found" });
  } catch (error) {
    return sendJSON(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
