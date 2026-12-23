export type TransactionAction = "IN" | "OUT";

export interface CategoryDTO {
  id: string;
  labelUnit?: "pcs" | "box" | null;
  code?: number;
  name: string;
  color: string;
  productCount: number;
  totalUnits: number;
  totalIndividualUnits?: number;
  totalValue?: number;
  lowStockCount?: number;
  reorderCost?: number;
}

export interface ProductDTO {
  id: string;
  code: number;
  lastSerial: number;
  barcode: string;
  name: string;
  category: string;
  unitType: string;
  unitsPerBox: number;
  quantity: number;
  lowStockThreshold: number;
  unitPrice: number;
  createdAt: string;
  updatedAt: string;
}

export const UNIT_TYPE_OPTIONS = [
  { value: "pcs", label: "Pieces (pcs)" },
  { value: "can", label: "Cans (can)" },
  { value: "bottle", label: "Bottles (btl)" },
  { value: "pair", label: "Pairs (pair)" },
  { value: "box", label: "Boxes (box)" },
] as const;

export function formatUnitLabel(
  unitType: string | null | undefined,
  count: number
): string {
  const normalized = (unitType ?? "pcs").trim().toLowerCase() || "pcs";
  if (normalized === "pcs") return "pcs";
  if (count === 1) return normalized;
  if (normalized === "box") return "boxes";
  return `${normalized}s`;
}

export function formatStockBreakdown(
  quantity: number,
  unitType: string | null | undefined = "pcs",
  unitsPerBox: number | null | undefined = 1
): string {
  const perBox = Math.max(1, unitsPerBox ?? 1);
  const unitLabel = formatUnitLabel(unitType, quantity);
  if (perBox <= 1) {
    return `${quantity} ${unitLabel}`;
  }
  const boxes = Math.floor(quantity / perBox);
  const remainder = quantity % perBox;
  if (boxes === 0) {
    return `${quantity} ${unitLabel}`;
  }
  const boxLabel = boxes === 1 ? "box" : "boxes";
  if (remainder === 0) {
    return `${quantity} ${unitLabel} (${boxes} ${boxLabel})`;
  }
  return `${quantity} ${unitLabel} (${boxes} ${boxLabel} + ${remainder})`;
}

export interface TransactionDTO {
  recordedByName: string | null;
  id: string;
  productId: string;
  productName: string;
  barcode: string;
  type: TransactionAction;
  quantityChanged: number;
  resultingStock: number;
  note: string | null;
  createdAt: string;
}

export type DashboardCategory = CategoryDTO & {
  products: Array<Pick<ProductDTO, "id" | "name" | "barcode" | "quantity"> & {
    individualUnits: number;
    stockValue: number;
    needsReorder: boolean;
    reorderCost: number;
  }>;
};

export interface DashboardData {
  totalProducts: number;
  totalItemsInStock: number;
  totalIndividualUnits: number;
  totalInventoryValue: number;
  lowStockCount: number;
  estimatedReorderBudget: number;
  lowStockProducts: ProductDTO[];
  categoryBreakdown: DashboardCategory[];
  recentTransactions: TransactionDTO[];
}

export type StockReview = {
  type: TransactionAction;
  lastSerial?: number;
  barcode: string;
  product: Pick<ProductDTO, "id" | "name" | "barcode" | "unitType">;
};

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: "NOT_FOUND" | "INSUFFICIENT_STOCK" | "DUPLICATE" | "VALIDATION" | "UNKNOWN" | "LABEL_MISMATCH"; barcode?: string; product?: ProductDTO };

export const CATEGORY_COLOR_MAP: Record<
  string,
  { dot: string; badge: string; bar: string }
> = {
  slate: {
    dot: "bg-slate-500",
    badge: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    bar: "bg-slate-500",
  },
  emerald: {
    dot: "bg-emerald-500",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
    bar: "bg-emerald-500",
  },
  sky: {
    dot: "bg-sky-500",
    badge: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
    bar: "bg-sky-500",
  },
  violet: {
    dot: "bg-violet-500",
    badge: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300",
    bar: "bg-violet-500",
  },
  amber: {
    dot: "bg-amber-500",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
    bar: "bg-amber-500",
  },
  rose: {
    dot: "bg-rose-500",
    badge: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
    bar: "bg-rose-500",
  },
};

export const CATEGORY_COLOR_OPTIONS = Object.keys(CATEGORY_COLOR_MAP);

export function getCategoryColorClasses(color?: string) {
  return CATEGORY_COLOR_MAP[color ?? "slate"] ?? CATEGORY_COLOR_MAP.slate;
}

export function getTargetParLevel(lowStockThreshold: number): number {
  return Math.max(lowStockThreshold * 2, 15);
}

export function getStockStatus(quantity: number, threshold: number): {
  label: "Out of Stock" | "Low Stock" | "In Stock";
  tone: "destructive" | "warning" | "success";
} {
  if (quantity <= 0) {
    return { label: "Out of Stock", tone: "destructive" };
  }
  if (quantity <= threshold) {
    return { label: "Low Stock", tone: "warning" };
  }
  return { label: "In Stock", tone: "success" };
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
