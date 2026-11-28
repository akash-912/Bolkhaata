import { z } from "zod";

const customerName = z.string().trim().min(1).max(120);
const customerPhone = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[+0-9(). -]+$/)
  .nullable();
const notes = z.string().trim().max(2000).nullable();
const positiveMoney = z
  .string()
  .regex(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,2})?$/, "Use a positive decimal amount with up to 2 decimal places");
const positiveQuantity = z
  .string()
  .regex(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/, "Use a positive quantity with up to 3 decimal places");

export const customerCreateSchema = z
  .object({
    name: customerName,
    phone: customerPhone.optional(),
    notes: notes.optional(),
  })
  .strict();

export const customerUpdateSchema = z
  .object({
    name: customerName.optional(),
    phone: customerPhone.optional(),
    notes: notes.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, "Provide at least one field to update");

export const customerIdSchema = z.string().uuid();

export const customerListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const creditInputSchema = z
  .object({
    customerId: customerIdSchema,
    note: z.string().trim().max(2000).nullable().optional(),
    items: z
      .array(
        z
          .object({
            productId: z.string().uuid().optional(),
            productName: z.string().trim().min(1).max(120),
            quantity: positiveQuantity,
            unitPrice: positiveMoney,
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();

export const repaymentInputSchema = z
  .object({
    customerId: customerIdSchema,
    amount: positiveMoney,
    note: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const idempotencyKeySchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/, "Invalid Idempotency-Key");

export type CustomerCreateInput = z.infer<typeof customerCreateSchema>;
export type CustomerUpdateInput = z.infer<typeof customerUpdateSchema>;
export type CreditInput = z.infer<typeof creditInputSchema>;
export type RepaymentInput = z.infer<typeof repaymentInputSchema>;
