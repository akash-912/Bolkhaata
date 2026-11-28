export interface CustomerSummary {
  id: string;
  name: string;
  phone: string | null;
  notes?: string | null;
  balance: string;
  createdAt: string;
}

export interface LedgerItem {
  id: string;
  productId?: string | null;
  productName: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
}

export interface LedgerEntry {
  id: string;
  type: "CREDIT" | "REPAYMENT";
  amount: string;
  note: string | null;
  occurredAt: string;
  createdAt?: string;
  customerId?: string;
  customer?: { id: string; name: string };
  items: LedgerItem[];
}

export interface CustomerDetail extends CustomerSummary {
  totals: {
    credit: string;
    repayment: string;
  };
  ledgerEntries: LedgerEntry[];
}

export interface ShopTotals {
  credit: string;
  repayment: string;
  balance: string;
  customerCount: number;
  activeCreditCustomersCount: number;
}

export interface CanonicalProduct {
  id: string;
  name: string;
  unit: string;
}

export interface ParsedVoiceItem {
  product_mention: string | null;
  quantity: string | null;
  unit: string | null;
  unit_price: string | null;
  canonical_product: CanonicalProduct | null;
}

export interface ParsedVoiceResult {
  intent:
    | "OPEN_CUSTOMER"
    | "ADD_CREDIT_ITEMS"
    | "RECORD_REPAYMENT"
    | "CORRECT_QUANTITY"
    | "CORRECT_PRICE"
    | "CORRECT_PRODUCT"
    | "DELETE_DRAFT_ITEM"
    | "CANCEL_DRAFT"
    | "UNKNOWN";
  customer_name: string | null;
  items: ParsedVoiceItem[];
  repayment_amount: string | null;
  target_item: string | null;
  correction_field: "quantity" | "price" | "product" | "item" | null;
  correction_value: string | null;
  target_item_product: CanonicalProduct | null;
  correction_product: CanonicalProduct | null;
  missing_fields: Array<{ field: string; question_hinglish: string }>;
}

export interface DraftItem {
  productId?: string;
  productName: string;
  quantity: string;
  unitPrice: string;
}

export function formatRupees(amount: string | number): string {
  const numericAmount = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(numericAmount)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numericAmount);
}
