"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireEditorSession, requireSession } from "@/lib/auth-session";
import { Prisma, type TransactionType } from "@/generated/prisma/client";
import type {
  ActionResult,
  CategoryDTO,
  DashboardData,
  ProductDTO,
  TransactionAction,
  TransactionDTO,
} from "@/lib/types";

const DEFAULT_CATEGORIES = [
  { name: "General", color: "slate" },
  { name: "Electronics", color: "sky" },
  { name: "Beverages", color: "emerald" },
  { name: "Groceries", color: "amber" },
  { name: "Office Supplies", color: "violet" },
] as const;

const categorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(80, "Name is too long"),
  color: z
    .enum(["slate", "emerald", "sky", "violet", "amber", "rose"])
    .default("slate"),
});

const productSchema = z.object({
  barcode: z.string().trim().min(1, "Barcode is required").max(128, "Barcode is too long"),
  name: z.string().trim().min(1, "Product name is required").max(160, "Name is too long"),
  category: z.string().trim().min(1, "Category is required").max(80).default("General"),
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
  barcode: z.string().trim().min(1, "Barcode is required").max(128),
  type: z.enum(["IN", "OUT"]),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(100_000),
  note: z.string().trim().max(240).optional(),
});

function serializeProduct(p: {
  id: string;
  barcode: string;
  name: string;
  category: string;
  quantity: number;
  lowStockThreshold: number;
  unitPrice: Prisma.Decimal;
  createdAt: Date;
  updatedAt: Date;
}): ProductDTO {
  return {
    id: p.id,
    barcode: p.barcode,
    name: p.name,
    category: p.category,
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
}): TransactionDTO {
  return {
    id: t.id,
    productId: t.productId,
    productName: t.product.name,
    barcode: t.product.barcode,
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
  const totalInventoryValue = products.reduce(
    (sum, p) => sum + p.quantity * Number(p.unitPrice),
    0
  );
  const lowStockProducts = products
    .filter((p) => p.quantity <= p.lowStockThreshold)
    .map(serializeProduct);

  // Build category breakdown (managed categories + any product categories)
  const colorByName = new Map(categories.map((c) => [c.name, c.color]));
  const idByName = new Map(categories.map((c) => [c.name, c.id]));
  const agg = new Map<string, { productCount: number; totalUnits: number }>();

  for (const p of products) {
    const entry = agg.get(p.category) ?? { productCount: 0, totalUnits: 0 };
    entry.productCount += 1;
    entry.totalUnits += p.quantity;
    agg.set(p.category, entry);
  }

  const categoryBreakdown: CategoryDTO[] = Array.from(agg.entries())
    .map(([name, stats]) => ({
      id: idByName.get(name) ?? name,
      name,
      color: colorByName.get(name) ?? "slate",
      productCount: stats.productCount,
      totalUnits: stats.totalUnits,
    }))
    .sort((a, b) => b.totalUnits - a.totalUnits);

  return {
    totalProducts,
    totalItemsInStock,
    totalInventoryValue,
    lowStockCount: lowStockProducts.length,
    lowStockProducts,
    categoryBreakdown,
    recentTransactions: recentTransactions.map(serializeTransaction),
  };
}

export async function getCategories(): Promise<CategoryDTO[]> {
  await requireSession();

  const existingCount = await prisma.category.count();
  if (existingCount === 0) {
    await prisma.category.createMany({
      data: DEFAULT_CATEGORIES.map((c) => ({ name: c.name, color: c.color })),
      skipDuplicates: true,
    });
  }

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
    id: c.id,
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
        color: parsed.data.color,
      },
    });
    revalidateInventoryViews();
    return {
      ok: true,
      data: {
        id: created.id,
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

export async function deleteCategory(id: string): Promise<ActionResult<{ id: string }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  try {
    const cat = await prisma.category.findUnique({ where: { id } });
    if (!cat) {
      return { ok: false, code: "NOT_FOUND", error: "Category not found." };
    }
    await prisma.category.delete({ where: { id } });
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

  const product = await prisma.product.findUnique({
    where: { barcode: trimmed },
  });

  return product ? serializeProduct(product) : null;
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
      await tx.category.upsert({
        where: { name: data.category },
        update: {},
        create: { name: data.category, color: "slate" },
      });

      const created = await tx.product.create({
        data: {
          barcode: data.barcode,
          name: data.name,
          category: data.category,
          quantity: data.quantity,
          lowStockThreshold: data.lowStockThreshold,
          unitPrice: new Prisma.Decimal(data.unitPrice.toFixed(2)),
        },
      });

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

      return created;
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

      await tx.category.upsert({
        where: { name: data.category },
        update: {},
        create: { name: data.category, color: "slate" },
      });

      const product = await tx.product.update({
        where: { id },
        data: {
          barcode: data.barcode,
          name: data.name,
          category: data.category,
          quantity: data.quantity,
          lowStockThreshold: data.lowStockThreshold,
          unitPrice: new Prisma.Decimal(data.unitPrice.toFixed(2)),
        },
      });

      const delta = data.quantity - existing.quantity;
      if (delta !== 0) {
        await tx.stockTransaction.create({
          data: {
            productId: product.id,
            type: delta > 0 ? "IN" : "OUT",
            quantityChanged: delta,
            resultingStock: product.quantity,
            note: "Manual edit adjustment",
          },
        });
      }

      return product;
    });

    revalidateInventoryViews();
    return { ok: true, data: serializeProduct(updated) };
  } catch (error) {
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

export async function scanAdjustStock(rawInput: {
  barcode: string;
  type: TransactionAction;
  quantity: number;
  note?: string;
}): Promise<ActionResult<{ product: ProductDTO; transaction: TransactionDTO }>> {
  const denied = await checkEditorAccess();
  if (denied) return denied;
  const parsed = scanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Invalid scan input",
    };
  }

  const { barcode, type, quantity, note } = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { barcode } });
      if (!product) {
        return { kind: "NOT_FOUND" as const };
      }

      if (type === "OUT" && product.quantity < quantity) {
        return {
          kind: "INSUFFICIENT_STOCK" as const,
          product: serializeProduct(product),
        };
      }

      const delta = type === "IN" ? quantity : -quantity;
      const updatedProduct = await tx.product.update({
        where: { id: product.id },
        data: {
          quantity: {
            increment: delta,
          },
        },
      });

      const createdTx = await tx.stockTransaction.create({
        data: {
          productId: updatedProduct.id,
          type,
          quantityChanged: delta,
          resultingStock: updatedProduct.quantity,
          note: note?.trim() || null,
        },
        include: {
          product: { select: { name: true, barcode: true } },
        },
      });

      return {
        kind: "OK" as const,
        product: serializeProduct(updatedProduct),
        transaction: serializeTransaction(createdTx),
      };
    });

    if (result.kind === "NOT_FOUND") {
      return {
        ok: false,
        code: "NOT_FOUND",
        barcode,
        error: `No product found for barcode "${barcode}".`,
      };
    }

    if (result.kind === "INSUFFICIENT_STOCK") {
      return {
        ok: false,
        code: "INSUFFICIENT_STOCK",
        product: result.product,
        error: `Insufficient stock for ${result.product.name}. Available: ${result.product.quantity}, requested out: ${quantity}.`,
      };
    }

    revalidateInventoryViews();
    return {
      ok: true,
      data: {
        product: result.product,
        transaction: result.transaction,
      },
    };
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
}): Promise<TransactionDTO[]> {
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
      product: { select: { name: true, barcode: true } },
    },
    orderBy: { createdAt: "desc" },
    take: options?.limit ?? 200,
  });

  return transactions.map(serializeTransaction);
}
