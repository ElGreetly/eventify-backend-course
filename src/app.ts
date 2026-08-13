import express from "express";
import venueRouter from "./routes/venue.router.js";
import { errorHandler } from "./middleware/error-handler.js";

const app = express();

app.use(express.json());

// ربط المسار الرئيسي للـ Venues
app.use("/v1/venues", venueRouter);

// تسجيل الـ Error Handler في النهاية دائماً
app.use(errorHandler);

export default app;