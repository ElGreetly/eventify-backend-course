import { Request, Response, NextFunction } from "express";
import { HttpError } from "../errors/http-error.js";

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof HttpError) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  console.error("[Unhandled Error]:", err);
  return res.status(500).json({ error: "Internal server error" });
};