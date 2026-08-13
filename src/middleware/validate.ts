import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { z } from "zod";
import { HttpError } from "../errors/http-error.ts";

const formatIssues = (issues: z.ZodIssue[]): string =>
  issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");

export const validate = <ReqBody>(
  schema: z.ZodType<ReqBody>
): RequestHandler<ParamsDictionary, unknown, ReqBody> => (
  req: Request<ParamsDictionary, unknown, ReqBody>,
  _res: Response,
  next: NextFunction
) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return next(new HttpError(400, formatIssues(result.error.issues)));
  }
  req.body = result.data;
  next();
};

export const validateQuery = <ReqQuery>(
  schema: z.ZodType<ReqQuery>
): RequestHandler<ParamsDictionary, unknown, unknown, ReqQuery> => (
  req: Request<ParamsDictionary, unknown, unknown, ReqQuery>,
  _res: Response,
  next: NextFunction
) => {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    return next(new HttpError(400, formatIssues(result.error.issues)));
  }
  req.query = result.data;
  next();
};
