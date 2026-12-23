ALTER TABLE "StockTransaction"
  ADD COLUMN IF NOT EXISTS "recordedById" TEXT,
  ADD COLUMN IF NOT EXISTS "recordedByName" TEXT;
