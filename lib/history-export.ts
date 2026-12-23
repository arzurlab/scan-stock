import ExcelJS from "exceljs";
import type { HistoryEntry } from "./history";

const navy = "FF142C43";
const teal = "FF0F766E";
const green = "FF047857";
const red = "FFBE123C";
const muted = "FF475569";
const white = "FFFFFFFF";
const header = 7;
const first = header + 1;
const signed = '"+ "#,##0;"− "#,##0;0';

function fill(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function font(size: number, argb: string, bold = false): Partial<ExcelJS.Font> {
  return { name: "Calibri", size, bold, color: { argb } };
}

function lines(text: string, width: number) {
  return text.split(/\r?\n/).reduce((sum, line) =>
    sum + Math.max(1, Math.ceil(line.length / width)), 0);
}

export async function buildHistoryExport(month: string, category: string, rows: HistoryEntry[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ScanStock";
  workbook.title = `${category} — ${month}`;
  workbook.calcProperties.fullCalcOnLoad = true;
  const last = header + rows.length;
  const sheet = workbook.addWorksheet("Transactions", {
    properties: { tabColor: { argb: teal } },
    views: [{ state: "frozen", ySplit: header, showGridLines: false, zoomScale: 90 }],
    pageSetup: {
      paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      horizontalCentered: true, printArea: `A1:I${last}`, printTitlesRow: "7:7",
      margins: { top: 0.4, bottom: 0.55, left: 0.3, right: 0.3, header: 0.15, footer: 0.25 },
    },
    headerFooter: { oddFooter: "&LScanStock    /    Transaction history&RPage &P of &N" },
  });
  sheet.columns = [18, 12, 37, 27, 14, 15, 17, 32, 24].map(width => ({ width }));
  const banner = (range: string, text: string, size: number, color: string, right = false) => {
    sheet.mergeCells(range);
    const cell = sheet.getCell(range.split(":")[0]);
    cell.value = text;
    cell.font = font(size, color, size > 10);
    cell.fill = fill(navy);
    cell.alignment = { vertical: "middle", horizontal: right ? "right" : "left", indent: 1, shrinkToFit: true };
  };
  banner("A1:E1", "", 10, "FF80E4D2");
  banner("F1:I1", "Phnom Penh time  (UTC+7)", 10, "FFC7D8E7", true);
  banner("A2:E2", category, 20, white);
  banner("F2:I2", month, 16, white, true);
  [24, 36, 6, 22, 32, 8, 28].forEach((height, i) => { sheet.getRow(i + 1).height = height; });

  let received = 0;
  let issued = 0;
  for (const tx of rows) {
    received += Math.max(0, tx.quantityChanged);
    issued += Math.max(0, -tx.quantityChanged);
  }
  const metrics = [
    { start: 1, end: 2, label: "TRANSACTIONS", col: "A", value: rows.length, color: muted, bg: "FFF1F5F9" },
    { start: 3, end: 3, label: "STOCK IN", col: "J", value: received, color: green, bg: "FFDCFCEB" },
    { start: 4, end: 5, label: "STOCK OUT", col: "K", value: issued, color: red, bg: "FFFFE6EB" },
    { start: 6, end: 9, label: "NET CHANGE", col: "F", value: received - issued, color: navy, bg: "FFE3EFFC" },
  ];
  for (const metric of metrics) {
    const { start, end, col, color, bg } = metric;
    for (const r of [4, 5]) {
      if (start !== end) sheet.mergeCells(r, start, r, end);
      const cell = sheet.getCell(r, start);
      cell.fill = fill(bg);
      cell.font = font(r === 4 ? 10 : 18, color, true);
      cell.alignment = { horizontal: "center", vertical: "middle" };
    }
    sheet.getCell(4, start).value = metric.label;
    const value = sheet.getCell(5, start);
    value.value = rows.length ? {
      formula: `SUBTOTAL(${col === "A" ? 103 : 109},${col}${first}:${col}${last})`,
      result: metric.value,
    } : 0;
    value.numFmt = col === "F" ? signed : "#,##0";
  }
  const titles = sheet.getRow(header);
  titles.values = ["Date", "Time", "Product", "Barcode / SKU", "Action", "Change", "New stock", "Note", "Recorded by", "In qty", "Out qty"];
  titles.eachCell(cell => {
    cell.font = font(11, white, true);
    cell.fill = fill(teal);
    cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  });
  // Hidden quantities let SUBTOTAL follow Excel's filters, even after sorting.
  sheet.getColumn("K").hidden = true;
  sheet.getColumn("J").hidden = true;
  for (const tx of rows) {
    // Excel dates have no time zone. Store the same wall time as the History page.
    const localTime = new Date(Date.parse(tx.createdAt) + 7 * 3600000);
    const day = new Date(Date.UTC(localTime.getUTCFullYear(), localTime.getUTCMonth(), localTime.getUTCDate()));
    const time = (localTime.getTime() - day.getTime()) / 86400000;
    const row = sheet.addRow([day, time, tx.productName, tx.barcode, tx.type, tx.quantityChanged, tx.resultingStock, tx.note ?? "", tx.recordedByName ?? "Not recorded"]);
    const n = row.number;
    row.height = Math.min(409, 12 + 16 * Math.max(lines(tx.productName, 29), lines(tx.note ?? "", 26), lines(tx.barcode, 23), lines(tx.recordedByName ?? "", 19)));
    row.getCell(1).numFmt = "dd mmm yyyy";
    row.getCell(2).numFmt = "hh:mm";
    row.getCell(4).numFmt = "@";
    row.getCell(6).numFmt = signed;
    row.getCell(7).numFmt = "#,##0";
    row.eachCell((cell, col) => {
      const center = col === 2 || col === 5;
      const numeric = col === 6 || col === 7;
      const movement = col === 5 || col === 6;
      const ink = movement ? (tx.type === "IN" ? green : red) : col === 3 || numeric ? navy : muted;
      cell.font = font(col === 4 ? 10 : 11, ink, movement || col === 3);
      cell.fill = fill(col === 5 ? (tx.type === "IN" ? "FFDCFCEB" : "FFFFE6EB") : n % 2 ? "FFF5F8FB" : white);
      cell.alignment = {
        vertical: "middle", horizontal: center ? "center" : numeric ? "right" : "left",
        indent: center ? 0 : 1, wrapText: [3, 4, 8, 9].includes(col),
      };
      cell.border = { bottom: { style: "hair", color: { argb: "FFDCE5ED" } } };
    });
    row.getCell(10).value = { formula: `MAX(F${n},0)`, result: Math.max(tx.quantityChanged, 0) };
    row.getCell(11).value = { formula: `MAX(-F${n},0)`, result: Math.max(-tx.quantityChanged, 0) };
  }
  sheet.autoFilter = `A${header}:K${last}`;
  const bytes = await workbook.xlsx.writeBuffer();
  const blob = new Blob([new Uint8Array(bytes)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const name = `${category}-${month}`.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, "-");
  return { blob, filename: `history-${name}.xlsx` };
}
