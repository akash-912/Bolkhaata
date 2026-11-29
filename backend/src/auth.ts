import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "./db";

const SHOPKEEPER_USERNAME = "shopkeeper";
const SESSION_COOKIE = "bolkhaata_session";
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const PIN_SCHEMA = z.string().regex(/^\d{4,8}$/, "PIN must be 4 to 8 digits");
const isProduction = process.env.NODE_ENV === "production";

const credentialsSchema = z.object({ pin: PIN_SCHEMA }).strict();
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ("none" as const) : ("strict" as const),
  path: "/api",
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function setSessionCookie(response: Response, token: string): void {
  response.cookie(SESSION_COOKIE, token, {
    ...cookieOptions,
    maxAge: SESSION_DURATION_MS,
  });
}

function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE, cookieOptions);
}

async function createSession(adminId: string, response: Response): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.adminSession.create({
    data: {
      adminId,
      tokenHash: hashToken(token),
      expiresAt,
    },
  });

  setSessionCookie(response, token);
}

export const authRouter = Router();

const loginRateLimit = rateLimit({
  windowMs: LOCKOUT_DURATION_MS,
  limit: MAX_FAILED_ATTEMPTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many login attempts. Try again later." },
});

authRouter.get("/status", async (request, response) => {
  const admin = await prisma.adminUser.findUnique({
    where: { username: SHOPKEEPER_USERNAME },
    select: { id: true },
  });

  let authenticated = false;
  const token = request.cookies[SESSION_COOKIE] as string | undefined;
  if (admin && token) {
    const session = await prisma.adminSession.findFirst({
      where: {
        adminId: admin.id,
        tokenHash: hashToken(token),
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    authenticated = session !== null;
  }

  response.setHeader("Cache-Control", "no-store");
  response.json({ setupRequired: admin === null, authenticated });
});

authRouter.post("/setup", async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid PIN" });
    return;
  }

  const existingAdmin = await prisma.adminUser.findUnique({
    where: { username: SHOPKEEPER_USERNAME },
    select: { id: true },
  });
  if (existingAdmin) {
    response.status(409).json({ error: "PIN setup has already been completed" });
    return;
  }

  const pinHash = await bcrypt.hash(parsed.data.pin, 12);
  try {
    const admin = await prisma.adminUser.create({
      data: { username: SHOPKEEPER_USERNAME, pinHash },
      select: { id: true },
    });
    await createSession(admin.id, response);
    response.status(201).json({ authenticated: true });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      response.status(409).json({ error: "PIN setup has already been completed" });
      return;
    }
    throw error;
  }
});

authRouter.post("/login", loginRateLimit, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid PIN" });
    return;
  }

  const admin = await prisma.adminUser.findUnique({
    where: { username: SHOPKEEPER_USERNAME },
  });

  if (!admin) {
    response.status(409).json({ error: "Complete PIN setup before logging in" });
    return;
  }

  const now = new Date();
  if (admin.lockedUntil && admin.lockedUntil > now) {
    response.setHeader("Retry-After", String(Math.ceil((admin.lockedUntil.getTime() - now.getTime()) / 1000)));
    response.status(429).json({ error: "Too many incorrect PIN attempts. Try again later." });
    return;
  }

  if (!(await bcrypt.compare(parsed.data.pin, admin.pinHash))) {
    const updatedAdmin = await prisma.adminUser.update({
      where: { id: admin.id },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
    });

    if (updatedAdmin.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      await prisma.adminUser.update({
        where: { id: admin.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: new Date(now.getTime() + LOCKOUT_DURATION_MS),
        },
      });
      response.setHeader("Retry-After", String(LOCKOUT_DURATION_MS / 1000));
      response.status(429).json({ error: "Too many incorrect PIN attempts. Try again later." });
      return;
    }

    response.status(401).json({ error: "Incorrect PIN" });
    return;
  }

  await prisma.adminUser.update({
    where: { id: admin.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });
  await prisma.adminSession.deleteMany({ where: { expiresAt: { lte: now } } });
  await createSession(admin.id, response);
  response.json({ authenticated: true });
});

authRouter.post("/logout", async (request, response) => {
  const token = request.cookies[SESSION_COOKIE] as string | undefined;
  if (token) {
    await prisma.adminSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  clearSessionCookie(response);
  response.status(204).end();
});

export async function requireAuth(
  request: Request,
  response: Response,
  next: (error?: unknown) => void,
): Promise<void> {
  const token = request.cookies[SESSION_COOKIE] as string | undefined;
  if (!token) {
    response.status(401).json({ error: "Authentication required" });
    return;
  }

  const session = await prisma.adminSession.findFirst({
    where: {
      tokenHash: hashToken(token),
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!session) {
    clearSessionCookie(response);
    response.status(401).json({ error: "Authentication required" });
    return;
  }

  next();
}
