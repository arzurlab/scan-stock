BEGIN;
ALTER TABLE "Category" ADD COLUMN "code" SERIAL UNIQUE;
ALTER TABLE "Product" ADD COLUMN "code" SERIAL UNIQUE,
  ADD COLUMN "lastSerial" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "StockTransaction" ADD COLUMN "pieceBarcode" TEXT;
CREATE TABLE "StockPiece" (
  "barcode" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL REFERENCES "Product"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "inStock" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "StockPiece_productId_barcode_idx" ON "StockPiece" ("productId", "barcode");

-- Existing transaction rows describe aggregate changes and have no known serial.
UPDATE "Product" SET "lastSerial" = quantity;
INSERT INTO "StockPiece" ("barcode", "productId", "inStock")
SELECT lpad(c.code::text, 4, '0') || lpad(p.code::text, 6, '0') || lpad(n::text, 8, '0'),
       p.id, true
FROM "Product" p JOIN "Category" c ON c.name = p.category
CROSS JOIN LATERAL generate_series(1, p.quantity) AS n;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Product" p LEFT JOIN "Category" c ON c.name = p.category
    WHERE c.id IS NULL OR c.code > 9999 OR p.code > 999999 OR p.quantity > 99999999 OR
      p.quantity <> (SELECT count(*) FROM "StockPiece" s WHERE s."productId" = p.id)) THEN
    RAISE EXCEPTION 'Cannot assign piece barcodes. Check category and inventory counts.';
  END IF;
END $$;
COMMIT;
