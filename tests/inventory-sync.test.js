import { expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { subscribeInventorySync } from "../hooks/use-inventory-sync";

const item = {
  id: "1", barcode: "123", name: "Water", category: "Drinks", unitType: "pcs",
  unitsPerBox: 1, quantity: 5, lowStockThreshold: 5, unitPrice: 2,
  createdAt: new Date(), updatedAt: new Date(),
};
const ledger = [];
const piece = { barcode: "000100000100000006", productId: item.id, inStock: false };
const db = {
  $transaction: async run => run(db),
  stockPiece: {
    findUnique: async ({ where }) => where.barcode === piece.barcode ? { ...piece, product: item } : null,
    updateMany: async ({ where, data }) => {
      if (where.product && (where.product.barcode !== item.barcode || where.product.name !== item.name)) return { count: 0 };
      if (where.barcode !== piece.barcode || where.inStock !== piece.inStock) return { count: 0 };
      piece.inStock = data.inStock;
      return { count: 1 };
    },
  },
  product: {
    findUnique: async () => item,
    findMany: async () => [item],
    aggregate: async () => ({ _count: 1, _max: { updatedAt: item.updatedAt } }),
    update: async ({ data }) => {
      item.quantity += data.quantity.increment;
      return item;
    },
  },
  category: {
    findMany: async () => [],
    aggregate: async () => ({ _count: 0, _max: { updatedAt: null } }),
  },
  stockTransaction: {
    findFirst: async () => ledger[0],
    findMany: async () => ledger,
    create: async ({ data }) => {
      const tx = { ...data, id: String(ledger.length), product: item, createdAt: new Date() };
      ledger.unshift(tx);
      return tx;
    },
  },
};
const revalidate = mock(() => {});
mock.module("next/cache", () => ({ revalidatePath: revalidate }));
mock.module("../lib/auth", () => ({ auth: { api: { getSession: async () => ({}) } } }));
mock.module("../lib/auth-session", () => ({ requireSession: async () => ({}), requireEditorSession: async () => ({}) }));
mock.module("../lib/prisma", () => ({ prisma: db }));
const { scanAdjustStock, getProducts, getDashboardData, getTransactionHistory, updateCategory, deleteCategory } = await import("../actions/inventory");
const { GET } = await import("../app/api/inventory/stream/route");

test("category edits preserve codes, rename linked products and protect nonempty categories", async () => {
  const original = db.$transaction;
  const category = { id: "cat1", name: "Drinks", code: 3, color: "sky" };
  const product = { category: "Drinks", quantity: 0 };
  const remove = mock(() => {});
  const rename = mock(({ where, data }) => {
    if (product.category === where.category) product.category = data.category;
  });
  db.$transaction = async run => run({
    $queryRaw: async (_, id, name) => id === category.id && name === category.name ? [category] : [],
    category: {
      update: async ({ where, data }) => {
        expect(where).toEqual({ id: category.id, name: category.name });
        return Object.assign(category, data);
      },
      delete: remove,
    },
    product: { updateMany: rename, count: async ({ where }) => Number(product.category === where.category) },
  });
  try {
    expect((await updateCategory("cat1", "Drinks", { name: "   " })).ok).toBe(false);
    expect((await updateCategory("cat1", "Drinks", { name: " Beverages ", color: "emerald" })).ok).toBe(true);
    expect(category).toEqual({ id: "cat1", name: "Beverages", color: "emerald", code: 3 });
    expect(product.category).toBe("Beverages");
    expect((await updateCategory("cat1", "Beverages", { name: "Beverages", color: "rose" })).ok).toBe(true);
    expect(category.color).toBe("rose");
    expect(rename).toHaveBeenCalledTimes(1);
    expect((await deleteCategory("cat1", "Drinks")).code).toBe("NOT_FOUND");
    expect((await deleteCategory("cat1", "Beverages")).ok).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    product.category = "Elsewhere";
    expect((await deleteCategory("cat1", "Beverages")).ok).toBe(true);
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    db.$transaction = original;
  }
});

test("both scans notify connected clients and update Dashboard and Products", async () => {
  const response = await GET(new NextRequest("http://localhost/api/inventory/stream"));
  const reader = response.body.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  try {
    expect(await read()).toContain("event: connected");
    for (const [type, expected] of [["IN", 6], ["OUT", 5]]) {
      revalidate.mockClear();
      const result = await scanAdjustStock({ barcode: "0001-000001-00000006", type });
      expect(result.ok).toBe(true);
      expect(result.data.generated).toBe(false);
      expect(await read()).toContain("event: inventory");
      expect(revalidate).toHaveBeenCalledWith("/");
      expect(revalidate).toHaveBeenCalledWith("/products");
      const dashboard = await getDashboardData();
      expect(dashboard.totalItemsInStock).toBe(expected);
      expect(dashboard.totalInventoryValue).toBe(expected * 2);
      expect(dashboard.lowStockCount).toBe(expected <= 5 ? 1 : 0);
      expect((await getProducts())[0].quantity).toBe(expected);
      const [latest] = await getTransactionHistory();
      expect(latest.category).toBe("Drinks");
      expect(latest.type).toBe(type);
      expect(latest.barcode).toBe(piece.barcode);
      const repeat = await scanAdjustStock({ barcode: piece.barcode, type });
      expect(repeat.code).toBe("DUPLICATE");
      expect(item.quantity).toBe(expected);
    }
    revalidate.mockClear();
    const denied = await scanAdjustStock({ barcode: item.barcode, type: "OUT", quantity: 10 });
    expect(denied.code).toBe("VALIDATION");
    expect((await scanAdjustStock({ barcode: piece.barcode, type: "IN", quantity: 2 })).code).toBe("VALIDATION");
    expect((await scanAdjustStock({ barcode: piece.barcode, type: "IN", unitMode: "box" })).code).toBe("VALIDATION");
    expect((await scanAdjustStock({ barcode: "000100000100000007", type: "OUT" })).code).toBe("NOT_FOUND");
    expect(revalidate).not.toHaveBeenCalled();
    expect(ledger).toHaveLength(2);
  } finally {
    await reader.cancel();
  }
});

test("Stock In issues a distinct piece per SKU scan and rejects unknown SKUs and SKU withdrawals", async () => {
  const saved = { ...item };
  const previousLength = ledger.length;
  const inserts = [];
  const findUnique = db.product.findUnique;
  const update = db.product.update;
  db.product.findUnique = async ({ where }) => where.barcode === "PEN-BLUE" ? item : null;
  db.product.update = async args => {
    if (!args.data.lastSerial) return update(args);
    item.lastSerial += args.data.lastSerial.increment;
    return item;
  };
  db.category.findUniqueOrThrow = async () => ({ code: 5 });
  db.$executeRaw = async (_, prefix, productId, inStock, start, end) => {
    inserts.push({ prefix, productId, inStock, start, end });
  };
  Object.assign(item, { code: 9, lastSerial: 5 });
  try {
    const receive = () => scanAdjustStock({ barcode: "PEN-BLUE", type: "IN" });
    const a = await receive();
    const b = await receive();
    expect(a.data.generated).toBe(true);
    expect(a.data.transaction.barcode).toBe("000500000900000006");
    expect(b.data.transaction.barcode).toBe("000500000900000007");
    expect(b.data.product.quantity).toBe(saved.quantity + 2);
    expect((await scanAdjustStock({ barcode: "PEN-BLUE", type: "OUT" })).code).toBe("VALIDATION");
    expect((await scanAdjustStock({ barcode: "unknown", type: "IN" })).code).toBe("NOT_FOUND");
    expect(inserts).toHaveLength(2);
    expect(inserts.every(row => row.inStock && row.start === row.end)).toBe(true);
    expect(ledger).toHaveLength(previousLength + 2);
  } finally {
    db.product.findUnique = findUnique;
    db.product.update = update;
    delete db.category.findUniqueOrThrow;
    delete db.$executeRaw;
    delete item.code;
    delete item.lastSerial;
    Object.assign(item, saved);
    ledger.splice(0, ledger.length - previousLength);
  }
});

test("camera pairs the printed name or SKU with a registered piece or box before either stock movement", async () => {
  const saved = { ...item };
  const before = ledger.length;
  const original = db.$transaction;
  const category = { name: item.category, id: "cat1", code: 1 };
  db.$transaction = async run => run({
    ...db,
    category: { update: async ({ data }) => Object.assign(category, data) },
    product: { ...db.product, updateMany: async ({ where, data }) => {
      if (where.category === item.category) Object.assign(item, data);
    } },
  });
  try {
    for (const [labelUnit, sku] of [["box", "123455432100"], ["pcs", "AB-001"]]) {
      item.barcode = sku;
      item.name = "Mineral Water 500 ml";
      expect((await updateCategory(category.id, category.name, { name: category.name, labelUnit })).ok).toBe(true);
      expect(category.labelUnit).toBe(labelUnit);
      expect(item.unitType).toBe(labelUnit);
      for (const type of ["IN", "OUT"]) {
        const scan = printedSku => scanAdjustStock({ type, barcode: piece.barcode, printedSku });
        const count = ledger.length;
        const qty = item.quantity;
        expect((await scan("wrong")).code).toBe("LABEL_MISMATCH");
        expect((await scan(" ")).code).toBe("VALIDATION");
        expect(piece.inStock).toBe(type === "OUT");
        expect(item.quantity).toBe(qty);
        expect(ledger.length).toBe(count);
        expect((await scan("Mineral Water")).code).toBe("LABEL_MISMATCH");
        const caption = (type === "IN") === (labelUnit === "box") ? sku : " MINERAL   water 500 ML ";
        const result = await scan(caption);
        expect(result.data.product.name).toBe(item.name);
        expect(result.data.product.barcode).toBe(sku);
        expect(result.data.product.unitType).toBe(labelUnit);
        expect(result.data.transaction.barcode).toBe(piece.barcode);
        expect(result.data.transaction.quantityChanged).toBe(type === "IN" ? 1 : -1);
        expect((await scan(item.name)).code).toBe("DUPLICATE");
        expect(ledger.length).toBe(count + 1);
      }
    }
  } finally {
    db.$transaction = original;
    Object.assign(item, saved);
    ledger.splice(0, ledger.length - before);
  }
});

test("stream reconnect catches missed scans and duplicate events share a refresh", async () => {
  const events = new EventTarget();
  const refresh = mock(() => {});
  const globals = {
    window: new EventTarget(),
    document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
    EventSource: class { constructor() { return events; } },
    BroadcastChannel: undefined,
  };
  events.close = mock(() => {});
  const original = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  try {
    const unsubscribe = subscribeInventorySync(refresh);
    try {
      events.dispatchEvent(new Event("connected"));
      events.dispatchEvent(new Event("inventory"));
      await Bun.sleep(160);
      expect(refresh).toHaveBeenCalledTimes(1);
      events.onerror();
      await Bun.sleep(5100);
      expect(refresh).toHaveBeenCalledTimes(2);
      events.dispatchEvent(new Event("connected"));
      await Bun.sleep(160);
      expect(refresh).toHaveBeenCalledTimes(3);
    } finally {
      unsubscribe();
    }
    expect(events.close).toHaveBeenCalledTimes(1);
  } finally {
    for (const key of Object.keys(globals)) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key]);
      else delete globalThis[key];
    }
  }
}, 8000);
