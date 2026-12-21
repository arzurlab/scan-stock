import type { Prisma } from "@/generated/prisma/client";
import { piecePrefix } from "./piece-codes";

export async function issuePieces(tx: Prisma.TransactionClient, productId: string, count: number, inStock: boolean) {
  // Incrementing the counter locks the product until this batch commits.
  const product = await tx.product.update({
    where: { id: productId },
    data: { lastSerial: { increment: count } },
  });
  const category = await tx.category.findUniqueOrThrow({ where: { name: product.category } });
  const prefix = piecePrefix(category.code, product.code);
  const end = product.lastSerial;
  if (end > 99999999) throw new Error("Piece serial limit reached");
  await tx.$executeRaw`
    INSERT INTO "StockPiece" ("barcode", "productId", "inStock")
    SELECT ${prefix} || lpad(n::text, 8, '0'), ${productId}, ${inStock}
    FROM generate_series(${end - count + 1}::integer, ${end}::integer) AS n
  `;
  return { first: prefix + String(end - count + 1).padStart(8, "0"), count };
}

export async function movePiece(
  tx: Prisma.TransactionClient, barcode: string, type: "IN" | "OUT", note?: string
) {
  const incoming = type === "IN";
  // Only one concurrent scan can transition the piece from its prior state.
  const changed = await tx.stockPiece.updateMany({
    where: { barcode, inStock: !incoming },
    data: { inStock: incoming },
  });
  const piece = await tx.stockPiece.findUnique({ where: { barcode } });
  if (!piece) return { ok: false, code: "NOT_FOUND", error: "Unknown piece label. For a new arrival, scan the product SKU in Stock In." } as const;
  if (!changed.count) {
    return {
      ok: false, code: "DUPLICATE",
      error: incoming ? "This piece is already in stock." : "This piece is already out of stock.",
    } as const;
  }
  return recordMovement(tx, piece.productId, barcode, type, note);
}

export async function scanPieceOrSku(
  tx: Prisma.TransactionClient, code: string, type: "IN" | "OUT", note?: string
) {
  const digits = code.replace(/[ -]/g, "");
  if (/^\d{18}$/.test(digits)) {
    const result = await movePiece(tx, digits, type, note);
    return { ...result, generated: false };
  }
  if (type === "OUT") {
    return { ok: false, code: "VALIDATION", error: "Stock Out requires the unique 18-digit piece label." } as const;
  }
  const sku = await tx.product.findUnique({ where: { barcode: code }, select: { id: true } });
  if (!sku) {
    return { ok: false, code: "NOT_FOUND", error: "Unknown SKU. Register the product in Products first." } as const;
  }
  const { first } = await issuePieces(tx, sku.id, 1, true);
  const result = await recordMovement(tx, sku.id, first, "IN", note);
  return { ...result, generated: true };
}

async function recordMovement(
  tx: Prisma.TransactionClient, productId: string, barcode: string, type: "IN" | "OUT", note?: string
) {
  const delta = type === "IN" ? 1 : -1;
  const product = await tx.product.update({
    where: { id: productId, ...(type === "OUT" ? { quantity: { gt: 0 } } : {}) },
    data: { quantity: { increment: delta } },
  });
  const transaction = await tx.stockTransaction.create({
    data: {
      productId: product.id, pieceBarcode: barcode, type,
      quantityChanged: delta, resultingStock: product.quantity, note: note?.trim() || null,
    },
    include: { product: { select: { name: true, barcode: true } } },
  });
  return { ok: true, product, transaction } as const;
}
