import { expect, test } from "bun:test";
import JsBarcode from "jsbarcode";
import ExcelJS from "exceljs";
import { labelWorkbook } from "../lib/label-export";
import { formatPieceCode, parsePieceCode, piecePrefix } from "../lib/piece-codes";
import { locateBars } from "../lib/label-caption";

test("label software receives exact registered barcodes and fixed-width codes as text", async () => {
  const product = { name: "Water", category: "Drinks", barcode: "001234" };
  const labels = [
    { barcode: "000900001300000001", inStock: false },
    { barcode: "000900001300000003", inStock: true },
  ];
  const blob = await labelWorkbook(product, labels);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  const sheet = book.getWorksheet("Labels");
  expect(sheet.rowCount).toBe(3);
  expect(sheet.getRow(2).values.slice(1)).toEqual([
    labels[0].barcode, "001234", "Water", "Drinks", "0009", "000013", "00000001", "Not in stock",
  ]);
  expect(sheet.getCell("A3").value).toBe(labels[1].barcode);
  expect(sheet.getCell("A3").numFmt).toBe("@");
  expect(sheet.getCell("G3").value).toBe("00000003");
});

test("the 18-digit code preserves the category, internal product number and serial", () => {
  expect(parsePieceCode("0001-000042-00000001")).toEqual({
    barcode: "000100004200000001", categoryCode: "0001", productCode: "000042", serial: "00000001",
  });
  expect(parsePieceCode("123455432100")).toBeNull();
  expect(parsePieceCode("PEN-BLUE")).toBeNull();
});

test("barcode retry finds the bars with or without a printed caption", () => {
  const output = {};
  JsBarcode(output, "000100004200000001", { format: "CODE128C" });
  const bars = output.encodings[0].data;
  const width = 800, height = 400;
  const data = new Uint8ClampedArray(width * height * 4).fill(75);
  const frame = { width, height, data };
  function rectangle(x, y, w, h, color) {
    for (let i = y; i < y + h; i++) {
      data.fill(color, 4 * (width * i + x), 4 * (width * i + x + w));
    }
  }
  rectangle(50, 80, 700, 240, 240);
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] === "1") rectangle(132 + i * 4, 148, 4, 104, 20);
  }
  rectangle(300, 265, 200, 32, 20);
  expect(locateBars(frame).span).toBe(536);
  rectangle(390, 102, 10, 30, 20);
  expect(locateBars(frame)).toMatchObject({ left: 132, span: 536, moduleWidth: 4 });
});

test("24 pieces share a category and product prefix with unique Code 128 labels", () => {
  const codes = Array.from({ length: 24 }, (_, i) =>
    piecePrefix(5, 8) + String(i + 1).padStart(8, "0")
  );
  expect(formatPieceCode(codes[0])).toBe("0005-000008-00000001");
  expect(formatPieceCode(codes[23])).toBe("0005-000008-00000024");
  const bars = codes.map(code => {
    const output = {};
    JsBarcode(output, code, { format: "CODE128C" });
    return output.encodings[0].data;
  });
  expect(new Set(bars).size).toBe(24);
  expect(piecePrefix(5, 9)).toBe("0005000009");
  expect(piecePrefix(6, 8)).toBe("0006000008");
  expect(() => piecePrefix(10000, 1)).toThrow();
  expect(() => piecePrefix(1, 1000000)).toThrow();
});
