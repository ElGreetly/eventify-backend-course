import http from "node:http";
import { createBookingTx } from "./bookings/create-booking.js";

const PORT = 3000;

const server = http.createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/bookings") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body);
        const booking = await createBookingTx(payload);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(booking));
      } catch (err: any) {
        const status = err.statusCode || 500;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found" }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on http://127.0.0.1:${PORT}`);
});
