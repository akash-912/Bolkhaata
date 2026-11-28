# BolKhaata Project Rules & Architecture

## Core Domain Rules
- Application Name: BolKhaata (voice-first customer CREDIT & REPAYMENT manager for Indian kirana stores).
- STRICT TERMINOLOGY: Always use the word **CREDIT**. NEVER use "Udhaar" in UI, buttons, transaction types, voice feedback, docs, or code identifiers.
- STRICT EXCLUSIONS: Do NOT build inventory tracking, stock alerts, barcode scanning, GST, billing/invoices, or payment methods (Cash/UPI/Bank).
- FINANCIAL SAFETY: Spoken confirmations ("haan", "done", "save kar do") must NEVER commit a transaction. Only manual UI confirmation buttons can write to the ledger. Use Prisma `Decimal` for all money—never floating-point math.

## Tech Stack & Folder Structure
- Monorepo: `BolKhaata/frontend` (React, Vite, TS, Tailwind CSS, React Router, Axios) and `BolKhaata/backend` (Node.js, Express, TS, PostgreSQL, Prisma, Zod, Groq SDK).
- Security: `GROQ_API_KEY` stays strictly on the backend. Auth uses Argon2id/bcrypt + HTTP-only session cookies.
- LLM Constraint: Groq LLM extracts structured JSON only; backend handles all balance math, validation, and Prisma transactions.

## Design System (Warm Ivory & Deep Burgundy)
- Primary Background: `#F7F3EA` | Primary Color: `#702F3B` | Secondary Color: `#C49A6C`
- Text Primary: `#292724` | Text Secondary: `#777067` | Borders: `#E5DED2`
- Success: `#477653` | Error: `#B7473D`
- Style: Clean Inter/Manrope typography, mobile-first, large touch targets, prominent rupee amounts. No neon gradients, glassmorphism, or excessive shadows.