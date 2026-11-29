import { Router, type NextFunction, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import jwt, { JsonWebTokenError } from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError } from "./errors";

const SHOPKEEPER_USERNAME = "shopkeeper";
const SESSION_COOKIE = "bolkhaata_session";
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const SESSION_ISSUER = "bolkhaata";
const SESSION_AUDIENCE = "bolkhaata-shopkeeper";
const SESSION_LIFETIME = "12h";
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const PIN_SCHEMA = z.string().regex(/^\d{4,8}$/, "PIN must be 4 to 8 digits");
const isProduction = process.env.NODE_ENV === "production";

const credentialsSchema = z.object({ pin: PIN_SCHEMA }).strict();
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ("none" as const) : ("lax" as const),
  path: "/",
};

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new HttpError(503, "Session authentication is not configured");
  }
  return secret;
}

function createSessionToken(adminId: string): string {
  return jwt.sign({}, getSessionSecret(), {
    algorithm: "HS256",
    audience: SESSION_AUDIENCE,
    expiresIn: SESSION_LIFETIME,
    issuer: SESSION_ISSUER,
    subject: adminId,
  });
}

function verifySessionToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, getSessionSecret(), {
      algorithms: ["HS256"],
      audience: SESSION_AUDIENCE,
      issuer: SESSION_ISSUER,
    });
    if (typeof payload === "string" || typeof payload.sub !== "string") return null;
    return payload.sub;
  } catch (error) {
    if (error instanceof JsonWebTokenError) return null;
    throw error;
  }
}

function setSessionCookie(response: Response, adminId: string): void {
  const token = createSessionToken(adminId);
  response.cookie(SESSION_COOKIE, token, {
    ...cookieOptions,
    maxAge: SESSION_MAX_AGE_MS,
  });
}

function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE, cookieOptions);
}

function createSession(adminId: string, response: Response): void {
  setSessionCookie(response, adminId);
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
  const token = request.cookies?.[SESSION_COOKIE];
  if (admin && typeof token === "string") {
    const subject = verifySessionToken(token);
    authenticated = subject === admin.id;
    if (!authenticated) clearSessionCookie(response);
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
    createSession(admin.id, response);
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
  createSession(admin.id, response);
  response.json({ authenticated: true });
});

authRouter.post("/logout", (_request, response) => {
  clearSessionCookie(response);
  response.status(204).end();
});

export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const token = request.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string") {
    response.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!verifySessionToken(token)) {
    clearSessionCookie(response);
    response.status(401).json({ error: "Authentication required" });
    return;
  }

  next();
}
