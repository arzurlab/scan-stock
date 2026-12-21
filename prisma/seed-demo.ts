import "dotenv/config";
import { prisma } from "../lib/prisma";
import { issuePieces } from "../lib/stock-pieces";

// Use separate, stable IDs so rerunning never resets stock after a test scan.
const samples = [
  ["Beverages", "Mineral Water 500 ml", 0.5, 48],
  ["Beverages", "Orange Juice 250 ml", 1.25, 4],
  ["Shirt", "Navy T-Shirt M", 5.28, 18],
  ["Shirt", "White T-Shirt XL", 5.28, 0],
  ["Shoes", "Safety Shoes 40", 26.4, 3],
  ["Shoes", "Safety Shoes 42", 26.4, 12],
  ["Office Supplies", "A4 Paper Ream", 4.5, 24],
  ["Office Supplies", "Blue Pen", 0.35, 5],
] as const;

const now = new Date();
const local = new Date(now.getTime() + 7 * 3600000);
const year = local.getUTCFullYear();
const month = local.getUTCMonth();
const prefix = "scanstock-demo-v1-";

const products = samples.map(([category, name, unitPrice, target], index) => {
  const id = prefix + index;
  const barcode = String(290000001 + index);
  let quantity = 0;
  // Phnom Penh morning receipts and afternoon issues.
  const changes = [
    [-3, 2, 30 + index],
    [-3, 19, -10],
    [-2, 4, 12],
    [-2, 23, -16],
    [-1, 1, 40],
    [-1, 15, -6],
    [0, 1, 5],
    [0, Math.min(15, local.getUTCDate()), target - (55 + index)],
  ];
  const movements = changes.map(([offset, day, delta], n) => {
    quantity += delta;
    const date = Date.UTC(year, month + offset, day, delta > 0 ? 2 : 8, index * 6);
    return {
      id: id + "-tx-" + n,
      productId: id,
      type: delta > 0 ? "IN" as const : "OUT" as const,
      quantityChanged: delta,
      resultingStock: quantity,
      createdAt: new Date(Math.min(date, now.getTime() - (changes.length - n) * 60000 - index * 1000)),
      note: delta > 0 ? "Demo receipt" : "Demo issue",
    };
  });
  return {
    product: {
      id, barcode, name: "[Demo] " + name, category, unitPrice, quantity,
      unitType: category === "Shoes" ? "pair" : "pcs",
      createdAt: movements[0].createdAt,
    },
    movements,
  };
});

async function seed() {
  const ids = products.map(({ product }) => product.id);
  const existing = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: { id: true },
  });
  const present = new Set(existing.map(row => row.id));
  const missing = products.filter(({ product }) => !present.has(product.id));
  if (missing.length) {
    // Fail atomically on barcode conflicts instead of modifying existing items.
    await prisma.$transaction(async tx => {
      await tx.category.createMany({
        data: Array.from(new Set(missing.map(row => row.product.category)), name => ({ name })),
        skipDuplicates: true,
      });
      await tx.product.createMany({ data: missing.map(row => row.product) });
      await tx.stockTransaction.createMany({ data: missing.flatMap(row => row.movements) });
      for (const { product } of missing) {
        if (product.quantity) await issuePieces(tx, product.id, product.quantity, true);
      }
    }, { timeout: 30000 });
  }
  const saved = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: { transactions: { orderBy: { createdAt: "asc" } } },
  });
  if (saved.length !== products.length) throw new Error("Missing demo products");
  for (const product of saved) {
    let balance = 0;
    for (const tx of product.transactions) {
      balance += tx.quantityChanged;
      if (balance !== tx.resultingStock || balance < 0) throw new Error("Invalid demo ledger");
    }
    if (balance !== product.quantity) throw new Error("Incorrect demo balance");
  }
  console.log("Added", missing.length, "products. Verified", saved.length, "demo balances and",
    saved.reduce((n, row) => n + row.transactions.length, 0), "transactions.");
}

if (process.env.SEED_DEMO !== "1") {
  console.log("Demo seed is disabled. Set SEED_DEMO=1 to run.");
} else {
  seed().catch(error => {
    console.error("Demo seed failed", error.code ?? error.name, error.message.slice(-180));
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}
