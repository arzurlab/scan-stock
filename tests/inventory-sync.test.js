import { expect, mock, test } from "bun:test";
import { Prisma } from "../generated/prisma/client";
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
const user = { id: "user-1", name: "Sok Dara" };
let role = "EDITOR";
mock.module("../lib/auth-session", () => ({
  requireSession: async () => ({}),
  requireEditorSession: async () => {
    if (role === "VIEWER") throw new Error("FORBIDDEN_EDITOR");
    return { session: { user }, role };
  },
}));
mock.module("../lib/prisma", () => ({ prisma: db }));
const { createProduct, updateProduct, previewStock, scanAdjustStock, getProducts, getDashboardData, getTransactionHistory, updateCategory, deleteCategory } = await import("../actions/inventory");
const { GET } = await import("../app/api/inventory/stream/route");

test("opening stock records the signed-in editor", async () => {
  const original = db.$transaction;
  const create = mock(() => ({}));
  const created = { ...item, code: 1, lastSerial: item.quantity };
  db.$transaction = async run => run({
    category: { upsert: async () => ({ id: "c" }), findUniqueOrThrow: async () => ({ code: 1 }) },
    $queryRaw: async () => [{ labelUnit: null }],
    $executeRaw: async () => {},
    product: { create: async () => created, update: async () => created },
    stockTransaction: { create },
  });
  try {
    expect((await createProduct(item)).ok).toBe(true);
    expect(create.mock.calls[0][0].data).toMatchObject({
      recordedById: user.id, recordedByName: user.name, type: "IN", quantityChanged: item.quantity,
    });
  } finally {
    db.$transaction = original;
  }
});

test("only owners can add units on edit and each addition issues labels and records one receipt", async () => {
  const original = db.$transaction;
  const current = { ...item, code: 13, lastSerial: 8, quantity: 5 };
  const inserts = mock(async () => {});
  const create = mock(async () => ({}));
  const update = mock(async ({ where, data }) => {
    if (data.quantity) {
      expect(where).toMatchObject({ quantity: current.quantity, lastSerial: current.lastSerial });
      current.quantity += data.quantity.increment;
    }
    if (data.lastSerial) current.lastSerial += data.lastSerial.increment;
    return { ...current };
  });
  db.$transaction = async run => run({
    category: { upsert: async () => ({ id: "c" }), findUniqueOrThrow: async () => ({ code: 9 }) },
    $queryRaw: async () => [{ labelUnit: null }],
    $executeRaw: inserts,
    product: { findUnique: async () => ({ ...current }), update },
    stockTransaction: { create },
  });
  const submit = addQuantity => updateProduct(item.id, { ...item, addQuantity, canAddStock: true });
  try {
    role = "VIEWER";
    expect((await submit(3)).ok).toBe(false);
    role = "EDITOR";
    expect((await submit(3)).ok).toBe(false);
    expect((await updateProduct(item.id, { ...item, quantity: 8 })).ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect((await submit(0)).ok).toBe(true);
    role = "OWNER";
    for (const invalid of [-1, 0.5, 1_000_000]) {
      expect((await submit(invalid)).ok).toBe(false);
    }
    expect(create).not.toHaveBeenCalled();
    expect(inserts).not.toHaveBeenCalled();
    expect((await submit(3)).data).toMatchObject({ quantity: 8, lastSerial: 11 });
    expect(inserts.mock.calls[0].slice(1)).toEqual(["0009000013", item.id, true, 9, 11]);
    expect(create.mock.calls[0][0].data).toMatchObject({
      recordedById: user.id, recordedByName: user.name, type: "IN", quantityChanged: 3, resultingStock: 8,
    });
    expect((await submit(3)).ok).toBe(false);
    expect(current.quantity).toBe(8);
    expect(create).toHaveBeenCalledTimes(1);
    expect(inserts).toHaveBeenCalledTimes(1);
  } finally {
    role = "EDITOR";
    db.$transaction = original;
  }
});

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
      const barcode = "0001-000001-00000006";
      const confirmation = (await previewStock(barcode, type)).data;
      user.name = type === "IN" ? "Sok Dara" : "Chan Bopha";
      const result = await scanAdjustStock({ barcode, type, confirmation, recordedByName: "Fake" });
      expect(result.ok).toBe(true);
      expect(result.data.generated).toBe(false);
      expect(await read()).toContain("event: inventory");
      expect(revalidate).toHaveBeenCalledWith("/");
      expect(revalidate).toHaveBeenCalledWith("/products");
      const dashboard = await getDashboardData();
      expect(dashboard.categoryBreakdown[0].products).toEqual([{
        id: item.id, name: item.name, barcode: item.barcode, quantity: expected,
        individualUnits: expected, stockValue: expected * 2, needsReorder: expected <= 5,
        reorderCost: expected <= 5 ? (15 - expected) * 2 : 0,
      }]);
      expect(dashboard.totalItemsInStock).toBe(expected);
      expect(dashboard.totalInventoryValue).toBe(expected * 2);
      expect(dashboard.lowStockCount).toBe(expected <= 5 ? 1 : 0);
      expect((await getProducts())[0].quantity).toBe(expected);
      const [latest] = await getTransactionHistory();
      expect(latest.recordedByName).toBe(user.name);
      expect(ledger[0].recordedById).toBe(user.id);
      expect(latest.category).toBe("Drinks");
      expect(latest.type).toBe(type);
      expect(latest.barcode).toBe(piece.barcode);
      const repeat = await scanAdjustStock({ barcode: piece.barcode, type, confirmation });
      expect(repeat.code).toBe("DUPLICATE");
      expect(item.quantity).toBe(expected);
    }
    revalidate.mockClear();
    const denied = await scanAdjustStock({ barcode: item.barcode, type: "OUT", quantity: 10 });
    expect(denied.code).toBe("VALIDATION");
    expect((await scanAdjustStock({ barcode: piece.barcode, type: "IN", quantity: 2 })).code).toBe("VALIDATION");
    expect((await scanAdjustStock({ barcode: piece.barcode, type: "IN", unitMode: "box" })).code).toBe("VALIDATION");
    expect((await previewStock("000100000100000007", "OUT")).code).toBe("NOT_FOUND");
    expect(revalidate).not.toHaveBeenCalled();
    expect(ledger).toHaveLength(2);
    expect(ledger[1].recordedByName).toBe("Sok Dara");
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
  db.product.findUnique = async ({ where }) => {
    const { id, barcode, name, unitType, lastSerial } = item;
    return where.barcode === barcode ? { id, barcode, name, unitType, lastSerial } : null;
  };
  db.product.update = async args => {
    if (!args.data.lastSerial) return update(args);
    if (Object.entries(args.where).some(([key, value]) => item[key] !== value)) {
      throw new Prisma.PrismaClientKnownRequestError("Product changed", { code: "P2025", clientVersion: "test" });
    }
    item.lastSerial += args.data.lastSerial.increment;
    return item;
  };
  db.category.findUniqueOrThrow = async () => ({ code: 5 });
  db.$executeRaw = async (_, prefix, productId, inStock, start, end) => {
    inserts.push({ prefix, productId, inStock, start, end });
  };
  Object.assign(item, { barcode: "PEN-BLUE", code: 9, lastSerial: 5 });
  try {
    const preview = async () => (await previewStock("PEN-BLUE", "IN")).data;
    const receive = confirmation => scanAdjustStock({ barcode: "PEN-BLUE", type: "IN", confirmation });
    const first = await preview();
    expect(first.product.name).toBe(item.name);
    expect(first.lastSerial).toBe(5);
    expect((await receive()).code).toBe("VALIDATION");
    expect((await receive({ ...first, product: { ...first.product, name: "changed" } })).code).toBe("VALIDATION");
    expect(inserts).toHaveLength(0);
    expect(item.quantity).toBe(saved.quantity);
    const a = await receive(first);
    expect((await receive(first)).code).toBe("VALIDATION");
    const b = await receive(await preview());
    expect(a.data.transaction.recordedByName).toBe(user.name);
    expect(a.data.generated).toBe(true);
    expect(a.data.transaction.barcode).toBe("000500000900000006");
    expect(b.data.transaction.barcode).toBe("000500000900000007");
    expect(b.data.product.quantity).toBe(saved.quantity + 2);
    expect((await previewStock("PEN-BLUE", "OUT")).code).toBe("VALIDATION");
    expect((await previewStock("unknown", "IN")).code).toBe("NOT_FOUND");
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

test("stock in verifies an existing label before receiving it", async () => {
  const before = ledger.length;
  const original = piece.inStock;
  try {
    piece.inStock = true;
    expect((await previewStock(piece.barcode, "IN")).code).toBe("DUPLICATE");
    piece.inStock = false;
    expect((await previewStock("000100000100000007", "IN")).code).toBe("NOT_FOUND");
    const { data } = await previewStock(piece.barcode, "IN");
    expect(data.product.name).toBe(item.name);
    const submit = confirmation => scanAdjustStock({ barcode: piece.barcode, type: "IN", confirmation });
    expect((await submit()).code).toBe("VALIDATION");
    expect((await submit({ ...data, type: "OUT" })).code).toBe("VALIDATION");
    expect((await submit({ ...data, product: { ...data.product, barcode: "changed" } })).code).toBe("VALIDATION");
    expect(piece.inStock).toBe(false);
    expect(ledger.length).toBe(before);
  } finally {
    piece.inStock = original;
  }
});

test("stock out previews are read-only and confirmations must match the current label and product", async () => {
  const before = ledger.length;
  const quantity = item.quantity;
  const original = piece.inStock;
  try {
    piece.inStock = false;
    expect((await previewStock(piece.barcode, "OUT")).code).toBe("DUPLICATE");
    expect((await previewStock("000100000100000007", "OUT")).code).toBe("NOT_FOUND");
    expect((await previewStock(item.barcode, "OUT")).code).toBe("VALIDATION");
    piece.inStock = true;
    const { data } = await previewStock("0001-000001-00000006", "OUT");
    expect(data.barcode).toBe(piece.barcode);
    expect(data.product).toMatchObject({ id: item.id, name: item.name, barcode: item.barcode });
    const submit = confirmation => scanAdjustStock({ barcode: piece.barcode, type: "OUT", confirmation });
    expect((await submit()).code).toBe("VALIDATION");
    expect((await submit({ ...data, barcode: "000100000100000007" })).code).toBe("VALIDATION");
    for (const key of ["id", "name", "barcode", "unitType"]) {
      expect((await submit({ ...data, product: { ...data.product, [key]: "changed" } })).code).toBe("VALIDATION");
    }
    expect(piece.inStock).toBe(true);
    expect(item.quantity).toBe(quantity);
    expect(ledger.length).toBe(before);
  } finally {
    piece.inStock = original;
  }
});

test("registered pieces and boxes support optional caption checks and confirmation in both directions", async () => {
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
        const confirmation = (await previewStock(piece.barcode, type)).data;
        const note = type === "OUT" && labelUnit === "box" ? "  Damaged seal  " : undefined;
        const scan = printedSku => scanAdjustStock({ type, barcode: piece.barcode, printedSku, confirmation, note });
        const count = ledger.length;
        const qty = item.quantity;
        expect((await scan("wrong")).code).toBe("LABEL_MISMATCH");
        expect((await scan(" ")).code).toBe("VALIDATION");
        expect(piece.inStock).toBe(type === "OUT");
        expect(item.quantity).toBe(qty);
        expect(ledger.length).toBe(count);
        expect((await scan("Mineral Water")).code).toBe("LABEL_MISMATCH");
        const caption = (type === "IN") === (labelUnit === "box") ? sku : " MINERAL   water 500 ML ";
        const result = await scan(type === "IN" ? caption : undefined);
        expect(result.data.product.name).toBe(item.name);
        expect(result.data.product.barcode).toBe(sku);
        expect(result.data.product.unitType).toBe(labelUnit);
        expect(result.data.transaction.barcode).toBe(piece.barcode);
        expect(result.data.transaction.quantityChanged).toBe(type === "IN" ? 1 : -1);
        expect(result.data.transaction.note).toBe(note?.trim() ?? null);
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
