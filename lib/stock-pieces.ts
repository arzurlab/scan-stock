import type { Prisma } from "@/generated/prisma/client";
import { labelUnit, parsePieceCode, piecePrefix } from "./piece-codes";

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

function normalizeName(text: string) {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

export async function movePiece(
  tx: Prisma.TransactionClient, barcode: string, type: "IN" | "OUT", note?: string, printedText?: string
) {
  const incoming = type === "IN";
  // The serial identifies the unit even if several products share a name.
  const piece = await tx.stockPiece.findUnique({
    where: { barcode },
    include: { product: true },
  });
  if (!piece) return { ok: false, code: "NOT_FOUND", error: "Unknown piece or box label. For a new arrival, scan the product SKU in Stock In." } as const;
  const { product } = piece;
  if (printedText !== undefined && printedText !== product.barcode &&
      normalizeName(printedText) !== normalizeName(product.name)) {
    return {
      ok: false, code: "LABEL_MISMATCH",
      error: "The text above the bars matches neither the product name nor the SKU. Stock has not changed.",
    } as const;
  }
  // Only one concurrent scan can transition the piece from its prior state.
  const changed = await tx.stockPiece.updateMany({
    where: {
      barcode, productId: piece.productId, inStock: !incoming,
      ...(printedText !== undefined && { product: { barcode: product.barcode, name: product.name } }),
    },
    data: { inStock: incoming },
  });
  if (!changed.count) {
    return {
      ok: false, code: "DUPLICATE", product,
      error: `${labelUnit(product.unitType)} already ${incoming ? "in" : "out of"} stock.`,
    } as const;
  }
  return recordMovement(tx, piece.productId, barcode, type, note);
}

export async function scanPieceOrSku(
  tx: Prisma.TransactionClient, code: string, type: "IN" | "OUT", note?: string, printedText?: string
) {
  const label = parsePieceCode(code);
  if (label) {
    const result = await movePiece(tx, label.barcode, type, note, printedText);
    return { ...result, generated: false };
  }
  if (printedText !== undefined || type === "OUT") {
    return { ok: false, code: "VALIDATION", error: "Stock Out requires the 18-digit piece or box code below the bars." } as const;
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
