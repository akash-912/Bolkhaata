import { Router } from "express";
import multer from "multer";
import { HttpError } from "../errors";
import { parseVoice, transcribeVoice } from "./voiceController";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const allowedAudioTypes = new Set([
  "audio/flac",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "audio/x-wav",
  "video/mp4",
]);

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 1,
    fields: 2,
    parts: 3,
  },
  fileFilter: (_request, file, callback) => {
    const mimeType = file.mimetype.split(";")[0].trim().toLowerCase();
    if (!allowedAudioTypes.has(mimeType)) {
      callback(new HttpError(415, "Unsupported audio format"));
      return;
    }
    callback(null, true);
  },
});

export const voiceRoutes = Router();

voiceRoutes.post(
  "/transcribe",
  audioUpload.single("audio"),
  transcribeVoice,
);
voiceRoutes.post("/parse", parseVoice);
