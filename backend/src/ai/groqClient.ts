import Groq from "groq-sdk";
import { HttpError } from "../errors";

let client: Groq | undefined;

export function getGroqClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new HttpError(503, "AI services are not configured");
  }

  if (!client) {
    client = new Groq({ apiKey, timeout: 60_000, maxRetries: 1 });
  }
  return client;
}

export function reportGroqFailure(operation: string, error: unknown): HttpError {
  console.error(`Groq ${operation} request failed`, {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return new HttpError(502, "AI service request failed. Please try again.");
}
