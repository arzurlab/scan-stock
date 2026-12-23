import ExcelJS from "exceljs";
import { parsePieceCode } from "./piece-codes";
import type { ProductDTO } from "./types";

export async function labelWorkbook(
  product: Pick<ProductDTO, "name" | "barcode" | "category">,
  labels: { barcode: string; inStock: boolean }[]
) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Labels", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    ["Barcode", 24], ["SKU", 26], ["Product", 36], ["Category", 24],
    ["Category code", 18], ["Product code", 18], ["Serial", 14], ["Status", 18],
  ].map(([header, width]) => ({ header: String(header), width: Number(width), style: { numFmt: "@" } }));
  sheet.getRow(1).font = { bold: true };
  for (const label of labels) {
    const code = parsePieceCode(label.barcode);
    if (!code) throw new Error("Invalid label");
    sheet.addRow([
      code.barcode, product.barcode, product.name, product.category,
      code.categoryCode, code.productCode, code.serial, label.inStock ? "In stock" : "Not in stock",
    ]);
  }
  return new Blob([new Uint8Array(await book.xlsx.writeBuffer())], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
