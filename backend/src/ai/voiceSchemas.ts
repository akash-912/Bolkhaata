import { z } from "zod";

const nullableText = (maxLength: number) =>
  z.string().trim().max(maxLength).nullable();

const positiveQuantity = z
  .string()
  .regex(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/)
  .nullable();
const positiveMoney = z
  .string()
  .regex(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,2})?$/)
  .nullable();

const clarificationFieldSchema = z.enum([
  "intent",
  "customer_name",
  "product",
  "quantity",
  "unit_price",
  "amount",
  "target_item",
]);

export const transcriptionRequestSchema = z
  .object({
    language: z.enum(["auto", "hi", "en"]).default("auto"),
  })
  .strict();

export const parseRequestSchema = z
  .object({
    transcript: z.string().trim().min(1).max(4000),
    context: z
      .object({
        activeCustomerName: z.string().trim().min(1).max(120).optional(),
        draftItems: z
          .array(
            z
              .object({
                productName: z.string().trim().min(1).max(120),
                quantity: z.string().max(32).nullable().optional(),
                unitPrice: z.string().max(32).nullable().optional(),
              })
              .strict(),
          )
          .max(30)
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const parsedItemSchema = z
  .object({
    product_mention: nullableText(120),
    quantity: positiveQuantity,
    unit: nullableText(32),
    unit_price: positiveMoney,
  })
  .strict();

const missingFieldSchema = z
  .object({
    field: clarificationFieldSchema,
    question_hinglish: z.string().trim().min(1).max(180),
  })
  .strict();

export const llmParseOutputSchema = z
  .object({
    intent: z.enum([
      "OPEN_CUSTOMER",
      "ADD_CREDIT_ITEMS",
      "RECORD_REPAYMENT",
      "CORRECT_QUANTITY",
      "CORRECT_PRICE",
      "CORRECT_PRODUCT",
      "DELETE_DRAFT_ITEM",
      "CANCEL_DRAFT",
      "UNKNOWN",
    ]),
    customer_name: nullableText(120),
    items: z.array(parsedItemSchema).max(20),
    repayment_amount: positiveMoney,
    target_item: nullableText(120),
    correction_field: z.enum(["quantity", "price", "product", "item"]).nullable(),
    correction_value: nullableText(120),
    missing_fields: z.array(missingFieldSchema).max(10),
  })
  .strict();

export type ParseRequest = z.infer<typeof parseRequestSchema>;
export type LlmParseOutput = z.infer<typeof llmParseOutputSchema>;
export type ClarificationField = z.infer<typeof clarificationFieldSchema>;
