import type { Request, Response } from "express";
import { HttpError } from "../errors";
import {
  parseRequestSchema,
  transcriptionRequestSchema,
} from "./voiceSchemas";
import { parseVoiceTranscript, transcribeAudio } from "./voiceService";

export async function transcribeVoice(request: Request, response: Response): Promise<void> {
  if (!request.file) {
    throw new HttpError(400, "Upload an audio file in the 'audio' field");
  }

  const parsed = transcriptionRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(400, "Language must be auto, hi, or en");
  }

  const text = await transcribeAudio(
    request.file.buffer,
    "voice-recording",
    request.file.mimetype,
    parsed.data.language,
  );
  response.json({ text });
}

export async function parseVoice(request: Request, response: Response): Promise<void> {
  const parsed = parseRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(400, "Provide a transcript and valid optional context");
  }

  response.json(await parseVoiceTranscript(parsed.data));
}
