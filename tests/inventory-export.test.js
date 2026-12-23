import { mock, test, expect } from "bun:test";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";

const product = {
  id: "a", barcode: "001", name: "Bottle", category: "Water",
  quantity: 24, lowStockThreshold: 5, unitsPerBox: 12, unitPrice: 2,
};
const products = [product, { ...product, category: "Food", id: "b", barcode: "002" }];
const transactions = [2, -5, -3, 20].map((quantityChanged, index) => ({
  product, productId: product.id, quantityChanged, recordedByName: "Sok Dara",
  createdAt: new Date(Date.UTC(2027, index, 1)),
  type: quantityChanged > 0 ? "IN" : "OUT",
}));
let empty = false;
mock.module("../lib/auth", () => ({ auth: { api: { getSession: async () => ({}) } } }));
mock.module("../lib/prisma", () => ({
  prisma: {
    product: { findMany: async () => empty ? [] : products },
    category: { findMany: async () => [{ name: "Water" }, { name: "Food" }] },
    stockTransaction: { findMany: async () => empty ? [] : transactions },
  },
}));
const { GET } = await import("../app/api/export/excel/route");

async function report(months) {
  const response = await GET(new NextRequest("http://localhost/api/export/excel?year=2027&months=" + months));
  expect(response.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await response.arrayBuffer());
  return book;
}

test("selected movements exclude February while March closing includes it", async () => {
  const book = await report("1,3");
  expect(book.getWorksheet("Jan").getColumn("K").values).toContain("Sok Dara");
  const detail = book.getWorksheet("Item Total Detail");
  const dash = book.getWorksheet("Dashboard");
  expect(detail.getCell("G7").value).toBe(10);
  expect(detail.getCell("H7").formula).toBe("'Jan'!E12+'Mar'!E12");
  expect(detail.getCell("R7").value).toBe(-5);
  expect(detail.getCell("J7").result).toBe(4);
  expect(detail.getCell("O7").result).toBe("Low Stock");
  expect(book.getWorksheet("Mar").getCell("D12").formula).toBe("'Jan'!G12+(-5)");
  expect(dash.getCell("I10").formula).toBe("'Item Total Detail'!Q8");
  expect(dash.getCell("B16").formula).toBe("'Jan'!I13");
  expect(dash.getCell("E16").formula).toBe("'Jan'!E20");
  expect(dash.getCell("B22").value).toBe(1);
  expect(dash.getCell("A11").hyperlink).toBe("#'Item Total Detail'!A10");
});

test("monthly logs separate interleaved stock in and out with independent totals", async () => {
  const extra = [-3, 4, -2].map((quantityChanged, i) => ({
    ...transactions[0], quantityChanged, type: quantityChanged > 0 ? "IN" : "OUT",
    createdAt: new Date(Date.UTC(2027, 0, i + 2)), resultingStock: [9, 13, 11][i],
    recordedByName: "Editor " + i,
  }));
  transactions.splice(1, 0, ...extra);
  try {
    const sheet = (await report("1")).getWorksheet("Jan");
    const titles = sheet.getColumn("A").values;
    const received = titles.findIndex(value => String(value).includes("STOCK IN (2 transactions)"));
    const issued = titles.findIndex(value => String(value).includes("STOCK OUT (2 transactions)"));
    expect(received).toBeGreaterThan(0);
    expect(issued).toBeGreaterThan(received + 4);
    for (const [start, type, qty] of [[received, "IN", 6], [issued, "OUT", 5]]) {
      expect(sheet.getCell(start + 2, 5).value).toBe(type);
      expect(sheet.getCell(start + 3, 5).value).toBe(type);
      expect(sheet.getCell(start + 4, 6).formula).toBe(`SUM(F${start + 2}:F${start + 3})`);
      expect(sheet.getCell(start + 4, 6).result).toBe(qty);
      expect(sheet.getCell(start + 4, 9).result).toBe(qty * 2);
    }
    expect(sheet.getCell(issued + 2, 6).value).toBe(3);
    expect(sheet.getCell(issued + 2, 7).value).toBe(9);
    expect(sheet.getCell(issued + 3, 11).value).toBe("Editor 2");
  } finally {
    transactions.splice(1, extra.length);
  }
});

test("full year has twelve months and no skipped movement column", async () => {
  const book = await report("all");
  expect(book.worksheets).toHaveLength(14);
  expect(book.getWorksheet("Item Total Detail").getCell("J7").formula).toBe("G7+H7-I7");
  expect(book.getWorksheet("Dashboard").getCell("B28").formula).toBe("B27");
});

test("empty inventory exports zero totals", async () => {
  empty = true;
  try {
    const book = await report("2");
    const feb = book.getWorksheet("Feb");
    for (const type of ["IN", "OUT"]) {
      const total = feb.getColumn("A").values.indexOf(`FEB STOCK ${type} TOTAL`);
      expect(total).toBeGreaterThan(0);
      expect(feb.getCell(total, 6).value).toBe(0);
      expect(feb.getCell(total, 9).value).toBe(0);
    }
    expect(book.getWorksheet("Dashboard").getCell("H10").value).toBe(0);
  } finally {
    empty = false;
  }
});
