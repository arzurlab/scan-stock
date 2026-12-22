"use server";

import { revalidatePath } from "next/cache";
import { issuePieces, scanPieceOrSku } from "@/lib/stock-pieces";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { emitInventoryChange } from "@/lib/inventory-events";
import type { HistoryEntry } from "@/lib/history";
import { requireEditorSession, requireSession } from "@/lib/auth-session";
import { Prisma, type TransactionType } from "@/generated/prisma/client";
import {
  getTargetParLevel,
  type ActionResult,
  type CategoryDTO,
  type DashboardData,
  type ProductDTO,
  type TransactionAction,
  type TransactionDTO,
} from "@/lib/types";

const categorySchema = z.object({
  labelUnit: z.enum(["pcs", "box"]).nullable().optional(),
  name: z.string().trim().min(1, "Category name is required").max(80, "Name is too long"),
  color: z
    .enum(["slate", "emerald", "sky", "violet", "amber", "rose"])
    .default("slate"),
});

const productSchema = z.object({
  barcode: z.string().trim().max(128).refine(
    value => !/^\d{18}$/.test(value.replace(/[ -]/g, "")), "18-digit codes are reserved for piece labels."
  ),
  name: z.string().trim().min(1, "Product name is required").max(160, "Name is too long"),
  category: z.string().trim().min(1, "Category is required").max(80).default("General"),
  unitType: z.string().trim().min(1, "Unit type is required").max(32).default("pcs"),
  unitsPerBox: z.coerce
    .number()
    .int("Units per box must be a whole number")
    .min(1, "Units per box must be at least 1")
    .max(10_000)
    .default(1),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number")
    .min(0, "Quantity cannot be negative")
    .max(1_000_000),
  lowStockThreshold: z.coerce
    .number()
    .int("Threshold must be a whole number")
    .min(0, "Threshold cannot be negative")
    .max(1_000_000),
  unitPrice: z.coerce
    .number()
    .finite("Price must be a valid number")
    .min(0, "Price cannot be negative")
    .max(10_000_000),
});

const scanSchema = z.object({
  // Keep the existing camera field compatible with labels printed with a name.
  printedSku: z.string().trim().min(1).max(160).optional(),
  barcode: z.string().trim().min(1).max(128),
  type: z.enum(["IN", "OUT"]),
  quantity: z.literal(1).optional(),
  unitMode: z.literal("unit").optional(),
  note: z.string().trim().max(240).optional(),
});

function serializeProduct(p: {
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
  unitPrice: Prisma.Decimal;
  createdAt: Date;
  updatedAt: Date;
}): ProductDTO {
  return {
    id: p.id,
    code: p.code,
    lastSerial: p.lastSerial,
    barcode: p.barcode,
    name: p.name,
    category: p.category,
    unitType: p.unitType,
    unitsPerBox: p.unitsPerBox,
    quantity: p.quantity,
    lowStockThreshold: p.lowStockThreshold,
    unitPrice: Number(p.unitPrice),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function serializeTransaction(t: {
  id: string;
  productId: string;
  type: TransactionType;
  quantityChanged: number;
  resultingStock: number;
  note: string | null;
  createdAt: Date;
  product: { name: string; barcode: string };
  pieceBarcode?: string | null;
}): TransactionDTO {
  return {
    id: t.id,
    productId: t.productId,
    productName: t.product.name,
    barcode: t.pieceBarcode ?? t.product.barcode,
    type: t.type,
    quantityChanged: t.quantityChanged,
    resultingStock: t.resultingStock,
    note: t.note,
    createdAt: t.createdAt.toISOString(),
  };
}

function revalidateInventoryViews() {
  revalidatePath("/");
  revalidatePath("/scan");
  revalidatePath("/products");
  revalidatePath("/history");
  emitInventoryChange();
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function checkEditorAccess(): Promise<ActionResult<never> | null> {
  try {
    await requireEditorSession();
    return null;
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN_EDITOR") {
      return {
        ok: false,
        code: "UNKNOWN",
        error: "View-Only account: ask an Owner to promote your role to edit stock.",
      };
    }
    return {
      ok: false,
      code: "UNKNOWN",
      error: "Please sign in to continue.",
    };
  }
}

export async function getDashboardData(): Promise<DashboardData> {
  await requireSession();
  const [products, categories, recentTransactions] = await Promise.all([
    prisma.product.findMany({
      orderBy: [{ quantity: "asc" }, { name: "asc" }],
    }),
    prisma.category.findMany({
      orderBy: { name: "asc" },
    }),
    prisma.stockTransaction.findMany({
      include: {
        product: { select: { name: true, barcode: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  const totalProducts = products.length;
  const totalItemsInStock = products.reduce((sum, p) => sum + p.quantity, 0);
  const totalIndividualUnits = products.reduce(
    (sum, p) => sum + p.quantity * Math.max(1, p.unitsPerBox),
    0
  );
  const totalInventoryValue = products.reduce(
    (sum, p) => sum + p.quantity * Number(p.unitPrice),
    0
  );
  const estimatedReorderBudget = products.reduce((sum, p) => {
    if (p.quantity > p.lowStockThreshold) return sum;
    const targetPar = getTargetParLevel(p.lowStockThreshold);
    return sum + Math.max(0, targetPar - p.quantity) * Number(p.unitPrice);
  }, 0);
  const lowStockProducts = products
    .filter((p) => p.quantity <= p.lowStockThreshold)
    .map(serializeProduct);

  // Build category breakdown (managed categories + any product categories)
  const colorByName = new Map(categories.map((c) => [c.name, c.color]));
  const idByName = new Map(categories.map((c) => [c.name, c.id]));
  const agg = new Map<
    string,
    {
      productCount: number;
      totalUnits: number;
      totalIndividualUnits: number;
      totalValue: number;
      lowStockCount: number;
      reorderCost: number;
    }
  >();

  for (const p of products) {
    const unitPrice = Number(p.unitPrice);
    const isLow = p.quantity <= p.lowStockThreshold;
    const targetPar = getTargetParLevel(p.lowStockThreshold);
    const reorderCost = isLow
      ? Math.max(0, targetPar - p.quantity) * unitPrice
      : 0;
    const entry = agg.get(p.category) ?? {
      productCount: 0,
      totalUnits: 0,
      totalIndividualUnits: 0,
      totalValue: 0,
      lowStockCount: 0,
      reorderCost: 0,
    };
    entry.productCount += 1;
    entry.totalUnits += p.quantity;
    entry.totalIndividualUnits += p.quantity * Math.max(1, p.unitsPerBox);
    entry.totalValue += p.quantity * unitPrice;
    entry.lowStockCount += isLow ? 1 : 0;
    entry.reorderCost += reorderCost;
    agg.set(p.category, entry);
  }

  const categoryBreakdown: CategoryDTO[] = Array.from(agg.entries())
    .map(([name, stats]) => ({
      id: idByName.get(name) ?? name,
      name,
      color: colorByName.get(name) ?? "slate",
      productCount: stats.productCount,
      totalUnits: stats.totalUnits,
      totalIndividualUnits: stats.totalIndividualUnits,
      totalValue: stats.totalValue,
      lowStockCount: stats.lowStockCount,
      reorderCost: stats.reorderCost,
    }))
    .sort((a, b) => b.totalUnits - a.totalUnits);

  return {
    totalProducts,
    totalItemsInStock,
    totalIndividualUnits,
    totalInventoryValue,
    lowStockCount: lowStockProducts.length,
    estimatedReorderBudget,
    lowStockProducts,
    categoryBreakdown,
    recentTransactions: recentTransactions.map(serializeTransaction),
  };
}

export async function getCategories(): Promise<CategoryDTO[]> {
  await requireSession();

  const [categories, products] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" } }),
    prisma.product.findMany({ select: { category: true, quantity: true } }),
  ]);

  const stats = new Map<string, { productCount: number; totalUnits: number }>();
  for (const p of products) {
    const current = stats.get(p.category) ?? { productCount: 0, totalUnits: 0 };
    current.productCount += 1;
    current.totalUnits += p.quantity;
    stats.set(p.category, current);
  }

  return categories.map((c) => ({
    labelUnit: c.labelUnit === "pcs" || c.labelUnit === "box" ? c.labelUnit : null,
    id: c.id,
    code: c.code,
    name: c.name,
    color: c.color,
    productCount: stats.get(c.name)?.productCount ?? 0,
    totalUnits: stats.get(c.name)?.totalUnits ?? 0,
  }));
}

export async function createCategory(
  rawInput: z.input<typeof categorySchema>
): Promise<ActionResult<CategoryDTO>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  const parsed = categorySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Invalid category data",
    };
  }

  try {
    const created = await prisma.category.create({
      data: {
        name: parsed.data.name,
        labelUnit: parsed.data.labelUnit,
        color: parsed.data.color,
      },
    });
    revalidateInventoryViews();
    return {
      ok: true,
      data: {
        id: created.id,
        labelUnit: parsed.data.labelUnit,
        code: created.code,
        name: created.name,
        color: created.color,
        productCount: 0,
        totalUnits: 0,
      },
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        code: "DUPLICATE",
        error: `Category "${parsed.data.name}" already exists.`,
      };
    }
    console.error("createCategory failed:", error);
    return { ok: false, code: "UNKNOWN", error: "Failed to create category." };
  }
}

export async function updateCategory(
  id: string,
  previousName: string,
  rawInput: z.input<typeof categorySchema>
): Promise<ActionResult<{ id: string }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  if (typeof id !== "string" || !id || typeof previousName !== "string" || !previousName) {
    return { ok: false, code: "VALIDATION", error: "Select an existing category." };
  }
  const parsed = categorySchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION", error: parsed.error.issues[0].message };
  }
  try {
    await prisma.$transaction(async tx => {
      // Product.category stores the name. Keep the numeric code on the same
      // category record so previously printed labels remain valid.
      const category = await tx.category.update({
        where: { id, name: previousName },
        data: parsed.data,
      });
      if (category.name !== previousName || parsed.data.labelUnit) {
        await tx.product.updateMany({
          where: { category: previousName },
          data: {
            category: category.name,
            ...(parsed.data.labelUnit && { unitType: parsed.data.labelUnit }),
          },
        });
      }
    });
    revalidateInventoryViews();
    return { ok: true, data: { id } };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { ok: false, code: "DUPLICATE", error: "A category with this name already exists." };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return { ok: false, code: "NOT_FOUND", error: "This category changed. Reopen it and try again." };
    }
    console.error("updateCategory failed:", error);
    return { ok: false, error: "Failed to update category." };
  }
}

export async function deleteCategory(id: string, name: string): Promise<ActionResult<{ id: string }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  if (typeof id !== "string" || !id || typeof name !== "string" || !name) {
    return { ok: false, code: "VALIDATION", error: "Select an existing category." };
  }
  try {
    const deleted = await prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Category" WHERE id = ${id} AND name = ${name} FOR UPDATE
      `;
      if (!locked.length) return "missing";
      if (await tx.product.count({ where: { category: name } })) return "in-use";
      await tx.category.delete({ where: { id, name } });
      return "deleted";
    });
    if (deleted === "missing") {
      return { ok: false, code: "NOT_FOUND", error: "This category changed. Reopen it and try again." };
    }
    if (deleted === "in-use") {
      return { ok: false, error: "This category is assigned to products." };
    }
    revalidateInventoryViews();
    return { ok: true, data: { id } };
  } catch (error) {
    console.error("deleteCategory failed:", error);
    return { ok: false, code: "UNKNOWN", error: "Failed to delete category." };
  }
}

export async function getProducts(options?: {
  search?: string;
  category?: string;
}): Promise<ProductDTO[]> {
  await requireSession();
  const search = options?.search?.trim();
  const category = options?.category?.trim();

  const where: Prisma.ProductWhereInput = {};
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { barcode: { contains: search, mode: "insensitive" } },
      { category: { contains: search, mode: "insensitive" } },
    ];
  }
  if (category && category !== "ALL") {
    where.category = category;
  }

  const products = await prisma.product.findMany({
    where,
    orderBy: { updatedAt: "desc" },
  });

  return products.map(serializeProduct);
}

export async function getProductByBarcode(barcode: string): Promise<ProductDTO | null> {
  await requireSession();
  const trimmed = barcode.trim();
  if (!trimmed) return null;

  const product = await prisma.product.findFirst({
    where: { OR: [{ barcode: trimmed }, { pieces: { some: { barcode: trimmed.replace(/[ -]/g, "") } } }] },
  });

  return product ? serializeProduct(product) : null;
}

async function ensureProductCategory(tx: Prisma.TransactionClient, name: string) {
  // Hold the category row while assigning the product so a concurrent rename
  // or deletion can't leave a dangling category name.
  const category = await tx.category.upsert({
    where: { name },
    update: {},
    create: { name, color: "slate" },
  });
  const locked = await tx.$queryRaw<{ labelUnit: string | null }[]>`
    SELECT "labelUnit" FROM "Category" WHERE id = ${category.id} AND name = ${name} FOR SHARE
  `;
  if (!locked.length) throw new Error("CATEGORY_CHANGED");
  return locked[0].labelUnit;
}

export async function createProduct(
  rawInput: z.input<typeof productSchema>,
  options?: { logInitialStock?: boolean; note?: string }
): Promise<ActionResult<ProductDTO>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  const parsed = productSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Invalid product data",
    };
  }

  const data = parsed.data;

  try {
    const product = await prisma.$transaction(async (tx) => {
      const labelUnit = await ensureProductCategory(tx, data.category);

      const created = await tx.product.create({
        data: {
          barcode: data.barcode || `SKU-${crypto.randomUUID().slice(0, 12)}`,
          name: data.name,
          category: data.category,
          unitType: labelUnit ?? data.unitType,
          unitsPerBox: data.unitsPerBox,
          quantity: data.quantity,
          lowStockThreshold: data.lowStockThreshold,
          unitPrice: new Prisma.Decimal(data.unitPrice.toFixed(2)),
        },
      });

      if (data.quantity > 0) await issuePieces(tx, created.id, data.quantity, true);

      if ((options?.logInitialStock ?? true) && data.quantity > 0) {
        await tx.stockTransaction.create({
          data: {
            productId: created.id,
            type: "IN",
            quantityChanged: data.quantity,
            resultingStock: created.quantity,
            note: options?.note ?? "Initial stock",
          },
        });
      }

      return { ...created, lastSerial: data.quantity };
    });

    revalidateInventoryViews();
    return { ok: true, data: serializeProduct(product) };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        code: "DUPLICATE",
        error: `A product with barcode "${data.barcode}" already exists.`,
      };
    }
    console.error("createProduct failed:", error);
    return { ok: false, code: "UNKNOWN", error: "Failed to create product." };
  }
}

export async function updateProduct(
  id: string,
  rawInput: z.input<typeof productSchema>
): Promise<ActionResult<ProductDTO>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  const parsed = productSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Invalid product data",
    };
  }

  const data = parsed.data;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.product.findUnique({ where: { id } });
      if (!existing) {
        throw new Error("PRODUCT_NOT_FOUND");
      }
      if (existing.category !== data.category && existing.lastSerial > 0) {
        throw new Error("LABEL_CATEGORY");
      }
      if (existing.quantity !== data.quantity) throw new Error("STOCK_CHANGED");

      const labelUnit = await ensureProductCategory(tx, data.category);

      const product = await tx.product.update({
        where: { id, category: existing.category, lastSerial: existing.lastSerial },
        data: {
          barcode: data.barcode || existing.barcode,
          name: data.name,
          category: data.category,
          unitType: labelUnit ?? data.unitType,
          unitsPerBox: data.unitsPerBox,
          lowStockThreshold: data.lowStockThreshold,
          unitPrice: new Prisma.Decimal(data.unitPrice.toFixed(2)),
        },
      });

      return product;
    });

    revalidateInventoryViews();
    return { ok: true, data: serializeProduct(updated) };
  } catch (error) {
    if (error instanceof Error && error.message === "STOCK_CHANGED") {
      return { ok: false, error: "Use piece scans to change stock. Reopen the product if it was scanned during editing." };
    }
    if (error instanceof Error && error.message === "LABEL_CATEGORY") {
      return { ok: false, error: "The category is encoded on issued labels and cannot be changed." };
    }
    if (error instanceof Error && error.message === "PRODUCT_NOT_FOUND") {
      return { ok: false, code: "NOT_FOUND", error: "Product not found." };
    }
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        code: "DUPLICATE",
        error: `Another product already uses barcode "${data.barcode}".`,
      };
    }
    console.error("updateProduct failed:", error);
    return { ok: false, code: "UNKNOWN", error: "Failed to update product." };
  }
}

export async function deleteProduct(id: string): Promise<ActionResult<{ id: string }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  try {
    await prisma.product.delete({ where: { id } });
    revalidateInventoryViews();
    return { ok: true, data: { id } };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return { ok: false, code: "NOT_FOUND", error: "Product not found." };
    }
    console.error("deleteProduct failed:", error);
    return { ok: false, code: "UNKNOWN", error: "Failed to delete product." };
  }
}

export async function getPieceLabels(productId: string, after = "", filter: "all" | "in" | "out" = "all") {
  await requireSession();
  return prisma.stockPiece.findMany({
    where: {
      productId, barcode: { gt: after },
      ...(filter === "all" ? {} : { inStock: filter === "in" }),
    },
    orderBy: { barcode: "asc" },
    take: 101,
    select: { barcode: true, inStock: true },
  });
}

export async function createPieceLabels(productId: string, count: number): Promise<ActionResult<{ first: string; count: number }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    return { ok: false, error: "Choose between 1 and 100 labels." };
  }
  const data = await prisma.$transaction(tx => issuePieces(tx, productId, count, false));
  revalidateInventoryViews();
  return { ok: true, data };
}

export async function scanAdjustStock(rawInput: {
  barcode: string;
  printedSku?: string;
  type: TransactionAction;
  quantity?: number;
  unitMode?: "unit" | "box";
  note?: string;
}): Promise<ActionResult<{ product: ProductDTO; transaction: TransactionDTO; generated: boolean }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  const parsed = scanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION", error: "Scan one SKU or piece label at a time." };
  }
  const { barcode, type, note, printedSku } = parsed.data;
  try {
    const result = await prisma.$transaction(async tx => {
      const move = await scanPieceOrSku(tx, barcode, type, note, printedSku);
      if (!move.ok && move.code === "DUPLICATE") {
        return { ...move, product: serializeProduct(move.product) };
      }
      if (!move.ok) return move;
      const { product, transaction } = move;
      return { ok: true, data: {
        product: serializeProduct(product), transaction: serializeTransaction(transaction), generated: move.generated,
      } } as const;
    });
    if (result.ok) revalidateInventoryViews();
    return result;
  } catch (error) {
    console.error("scanAdjustStock failed:", error);
    return { ok: false, code: "UNKNOWN", error: "Failed to update stock." };
  }
}

export async function getTransactionHistory(options?: {
  type?: TransactionAction | "ALL";
  search?: string;
  from?: string;
  to?: string;
  limit?: number;
}): Promise<HistoryEntry[]> {
  await requireSession();
  const where: Prisma.StockTransactionWhereInput = {};

  if (options?.type && options.type !== "ALL") {
    where.type = options.type;
  }

  const search = options?.search?.trim();
  if (search) {
    where.OR = [
      { product: { name: { contains: search, mode: "insensitive" } } },
      { product: { barcode: { contains: search, mode: "insensitive" } } },
      { pieceBarcode: { contains: search.replace(/[ -]/g, "") } },
      { note: { contains: search, mode: "insensitive" } },
    ];
  }

  if (options?.from || options?.to) {
    where.createdAt = {};
    if (options.from) {
      const fromDate = new Date(`${options.from}T00:00:00.000Z`);
      if (!Number.isNaN(fromDate.getTime())) {
        where.createdAt.gte = fromDate;
      }
    }
    if (options.to) {
      const toDate = new Date(`${options.to}T23:59:59.999Z`);
      if (!Number.isNaN(toDate.getTime())) {
        where.createdAt.lte = toDate;
      }
    }
  }

  const transactions = await prisma.stockTransaction.findMany({
    where,
    include: {
      product: { select: { name: true, barcode: true, category: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options?.limit ?? 200,
  });

  return transactions.map((tx) => ({
    ...serializeTransaction(tx),
    category: tx.product.category,
  }));
}
