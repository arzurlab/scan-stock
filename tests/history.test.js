import { expect, test } from "bun:test";
import { groupHistory } from "../lib/history";
import ExcelJS from "exceljs";
import { buildHistoryExport } from "../lib/history-export";

test("group workbook contains only displayed rows in order with local dates and text barcodes", async () => {
  const sample = {
    productName: "Water", barcode: "00123", category: "Food / Drink",
    type: "IN", quantityChanged: 5, resultingStock: 5, createdAt: "2026-12-31T17:00:00Z",
  };
  const [group] = groupHistory([
    { ...sample, type: "OUT", quantityChanged: -2, resultingStock: 3, createdAt: "2026-12-31T17:15:00Z" },
    sample,
    { ...sample, category: "Other" },
    { ...sample, createdAt: "2026-12-31T16:59:59Z" },
  ]);
  const [category, rows] = group.categories[0];
  const { blob, filename } = await buildHistoryExport(group.month, category, rows);
  expect(filename).toBe("history-Food-Drink-January-2027.xlsx");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  const sheet = book.getWorksheet("Transactions");
  expect(sheet.rowCount).toBe(9);
  expect(sheet.getCell("A1").value).toBe("");
  expect(sheet.getCell("A2").value).toBe("Food / Drink");
  expect(sheet.getCell("F2").value).toBe("January 2027");
  expect(sheet.getCell("A9").value.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  expect(sheet.getCell("B8").value.toISOString().slice(11, 16)).toBe("00:15");
  expect(sheet.getCell("D8").value).toBe("00123");
  expect(sheet.getCell("F8").value).toBe(-2);
  expect(sheet.getCell("F9").value).toBe(5);
  expect(sheet.getCell("G8").value).toBe(3);
  expect(["A5", "C5", "D5", "F5"].map(address => sheet.getCell(address).result)).toEqual([2, 5, 2, 3]);
  expect(sheet.getCell("F5").formula).toBe("SUBTOTAL(109,F8:F9)");
  expect(sheet.autoFilter).toBe("A7:J9");
  expect(sheet.getColumn("I").hidden).toBe(true);
  expect(sheet.views[0].ySplit).toBe(7);
  expect(sheet.pageSetup.printArea).toBe("A1:H9");
});

test("long piece codes keep leading zeros and notes have room to wrap", async () => {
  const row = {
    createdAt: "2026-12-21T08:15:00Z", productName: "Pen", barcode: "000500000900000001",
    type: "OUT", quantityChanged: -1, resultingStock: 0, note: "Long note ".repeat(18),
  };
  const { blob } = await buildHistoryExport("December 2026", "Office Supplies", [row]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  const sheet = book.getWorksheet("Transactions");
  expect(sheet.getCell("D8").value).toBe(row.barcode);
  expect(sheet.getCell("D8").numFmt).toBe("@");
  expect(sheet.getCell("F5").result).toBe(-1);
  expect(sheet.getCell("H8").alignment.wrapText).toBe(true);
  expect(sheet.getRow(8).height).toBeGreaterThan(28);
});

test("month boundaries use Phnom Penh time and keep different years separate", () => {
  const rows = [
    { createdAt: "2026-12-31T17:00:00Z", category: "Water" },
    { createdAt: "2026-12-31T16:59:59Z", category: "Water" },
    { createdAt: "2026-01-01T00:00:00Z", category: "Water" },
  ];
  expect(groupHistory(rows).map(group => group.month)).toEqual([
    "January 2027", "December 2026", "January 2026",
  ]);
});

test("categories sort alphabetically and keep newest scans first after filtering", () => {
  const rows = ["Water", "Food", "Water", "Shoes"].map((category, i) => ({
    category, createdAt: new Date(Date.UTC(2026, 11, 20 - i)).toISOString(),
  }));
  const [month] = groupHistory(rows);
  expect(month.categories.map(([name]) => name)).toEqual(["Food", "Shoes", "Water"]);
  expect(month.categories[2][1]).toEqual([rows[0], rows[2]]);
  expect(groupHistory(rows.filter(row => row.category === "Food"))[0].categories)
    .toEqual([["Food", [rows[1]]]]);
  expect(groupHistory([])).toEqual([]);
});
