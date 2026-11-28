import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

function isPrismaError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError;
}

export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (response.headersSent) return;

  if (error instanceof HttpError) {
    response.status(error.statusCode).json({ error: error.message });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: "Invalid request",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof multer.MulterError) {
    const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    response.status(statusCode).json({
      error:
        error.code === "LIMIT_FILE_SIZE"
          ? "Audio file exceeds the 25 MB limit"
          : "Invalid audio upload",
    });
    return;
  }

  if (isPrismaError(error)) {
    if (error.code === "P2002") {
      response.status(409).json({ error: "A record with these details already exists" });
      return;
    }
    if (error.code === "P2003") {
      response.status(409).json({ error: "The record is referenced by other records" });
      return;
    }
    if (error.code === "P2025") {
      response.status(404).json({ error: "Record not found" });
      return;
    }
    if (error.code === "P2034") {
      response.status(409).json({ error: "Concurrent update conflict. Please retry." });
      return;
    }
  }

  console.error("Unhandled API error:", error);
  response.status(500).json({ error: "Internal server error" });
}
