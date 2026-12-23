import type { Prisma } from "@/generated/prisma/client";
import type { StockReview } from "./types";
import { labelUnit, parsePieceCode, piecePrefix } from "./piece-codes";

type Recorder = { recordedById: string; recordedByName: string };

export async function issuePieces(
  tx: Prisma.TransactionClient, productId: string, count: number, inStock: boolean,
  expected?: StockReview["product"] & { lastSerial: number }
) {
  // Incrementing the counter locks the product until this batch commits.
  const product = await tx.product.update({
    where: { ...expected, id: productId },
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

async function movePiece(
  tx: Prisma.TransactionClient, confirmation: StockReview, recorder: Recorder, note?: string, printedText?: string
) {
  const { barcode, type } = confirmation;
  const incoming = type === "IN";
  // The serial identifies the unit even if several products share a name.
  const piece = await tx.stockPiece.findUnique({
    where: { barcode },
    include: { product: true },
  });
  if (!piece) return { ok: false, code: "NOT_FOUND", error: "Unknown piece or box label. For a new arrival, scan the product SKU in Stock In." } as const;
  const { product } = piece;
  if (confirmation.lastSerial !== undefined ||
      confirmation.product.id !== product.id || confirmation.product.name !== product.name ||
      confirmation.product.barcode !== product.barcode || confirmation.product.unitType !== product.unitType) {
    return { ok: false, code: "VALIDATION", error: "Scan again to confirm the current product." } as const;
  }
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
      product: { barcode: product.barcode, name: product.name, unitType: product.unitType },
    },
    data: { inStock: incoming },
  });
  if (!changed.count) {
    return {
      ok: false, code: "DUPLICATE", product,
      error: `${labelUnit(product.unitType)} already ${incoming ? "in" : "out of"} stock.`,
    } as const;
  }
  return recordMovement(tx, piece.productId, barcode, type, recorder, note);
}

export async function scanPieceOrSku(
  tx: Prisma.TransactionClient, confirmation: StockReview, recorder: Recorder, note?: string, printedText?: string
) {
  const { barcode, type, product: sku, lastSerial } = confirmation;
  if (parsePieceCode(barcode)) {
    const result = await movePiece(tx, confirmation, recorder, note, printedText);
    return { ...result, generated: false };
  }
  if (printedText !== undefined || type !== "IN" || sku.barcode !== barcode || lastSerial === undefined) {
    return { ok: false, code: "VALIDATION", error: "Scan the product SKU again to receive a new unit." } as const;
  }
  // Match the reviewed product and serial counter in the same update that allocates the label.
  const { first } = await issuePieces(tx, sku.id, 1, true, { ...sku, lastSerial });
  const result = await recordMovement(tx, sku.id, first, "IN", recorder, note);
  return { ...result, generated: true };
}

async function recordMovement(
  tx: Prisma.TransactionClient, productId: string, barcode: string, type: "IN" | "OUT", recorder: Recorder, note?: string
) {
  const delta = type === "IN" ? 1 : -1;
  const product = await tx.product.update({
    where: { id: productId, ...(type === "OUT" ? { quantity: { gt: 0 } } : {}) },
    data: { quantity: { increment: delta } },
  });
  const transaction = await tx.stockTransaction.create({
    data: {
      ...recorder,
      productId: product.id, pieceBarcode: barcode, type,
      quantityChanged: delta, resultingStock: product.quantity, note: note?.trim() || null,
    },
    include: { product: { select: { name: true, barcode: true } } },
  });
  return { ok: true, product, transaction } as const;
}
