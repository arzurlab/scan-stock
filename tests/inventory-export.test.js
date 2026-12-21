import { mock, test, expect } from "bun:test";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";

const product = {
  id: "a", barcode: "001", name: "Bottle", category: "Water",
  quantity: 24, lowStockThreshold: 5, unitsPerBox: 12, unitPrice: 2,
};
const products = [product, { ...product, category: "Food", id: "b", barcode: "002" }];
const transactions = [2, -5, -3, 20].map((quantityChanged, index) => ({
  product, productId: product.id, quantityChanged,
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
    expect(book.getWorksheet("Dashboard").getCell("H10").value).toBe(0);
  } finally {
    empty = false;
  }
});
