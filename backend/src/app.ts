import express from "express";
import cookieParser from "cookie-parser";
import { z } from "zod";
import cors from "cors";
import { authRouter, requireAuth } from "./auth";
import { errorHandler } from "./errors";
import { customerRoutes } from "./routes/customerRoutes";
import { ledgerRoutes } from "./routes/ledgerRoutes";
import { voiceRoutes } from "./ai/voiceRoutes";

const app = express();

app.set("trust proxy", 1);
const allowedOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:5173", "http://127.0.0.1:5173"]),
].filter((origin): origin is string => Boolean(origin));
const corsOptions = {
  origin: (
    origin: string | undefined,
    callback: (error: Error | null, allow?: boolean) => void,
  ) => {
    callback(null, !origin || allowedOrigins.includes(origin));
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api", requireAuth);
app.use("/api/customers", customerRoutes);
app.use("/api/ledger", ledgerRoutes);
app.use("/api/voice", voiceRoutes);

app.use(errorHandler);

export const portSchema = z.coerce.number().int().min(1).max(65535);
export default app;
