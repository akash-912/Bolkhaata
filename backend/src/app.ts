import express from "express";
import cookieParser from "cookie-parser";
import { z } from "zod";
import { authRouter, requireAuth } from "./auth";
import { errorHandler } from "./errors";
import { customerRoutes } from "./routes/customerRoutes";
import { ledgerRoutes } from "./routes/ledgerRoutes";
import { voiceRoutes } from "./ai/voiceRoutes";

const app = express();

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
