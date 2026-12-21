import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStockStatus, getTargetParLevel } from "@/lib/types";

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTH_LONG = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
] as const;

const CATEGORY_BANNER_FILLS = [
  "FF1D4ED8", // blue
  "FF3730A3", // indigo
  "FF0F766E", // teal
  "FFB45309", // amber
  "FF6D28D9", // violet
  "FFBE123C", // rose
  "FF15803D", // green
];

const CATEGORY_SUBTOTAL_FILLS = [
  "FFDBEAFE",
  "FFE0E7FF",
  "FFCCFBF1",
  "FFFEF3C7",
  "FFEDE9FE",
  "FFFFE4E6",
  "FFDCFCE7",
];

const NAVY = "FF1B365D";
const STEEL = "FF2C5F8A";
const SLATE_LIGHT = "FFF1F5F9";
const ZEBRA = "FFF8FAFC";
const GRAND_FILL = "FFD9E2EC";
const BORDER_COLOR = "FFCBD5E1";

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: BORDER_COLOR } },
  bottom: { style: "thin", color: { argb: BORDER_COLOR } },
  left: { style: "thin", color: { argb: BORDER_COLOR } },
  right: { style: "thin", color: { argb: BORDER_COLOR } },
};

function parseMonthsParam(param: string | null): number[] {
  if (!param || param.toLowerCase() === "all") {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }
  const parsed = param
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
  const unique = Array.from(new Set(parsed)).sort((a, b) => a - b);
  return unique.length > 0 ? unique : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
}

function autoFitColumns(
  worksheet: ExcelJS.Worksheet,
  minWidth = 11,
  maxWidth = 34
) {
  worksheet.columns.forEach((column) => {
    let maxLength = minWidth;
    if (typeof column.eachCell === "function") {
      column.eachCell({ includeEmpty: false }, (cell) => {
        // A merged caption spans several columns and should not widen each one.
        if (cell.isMerged) return;
        const val = cell.value;
        let text = "";
        if (val === null || val === undefined) {
          text = "";
        } else if (val instanceof Date) {
          text = "2026-12-31 23:59";
        } else if (typeof val === "object" && "result" in val && val.result !== undefined) {
          text = String(val.result);
        } else if (typeof val === "object" && "formula" in val) {
          text = "1,000,000.00";
        } else if (typeof val === "object" && "text" in val) {
          text = String(val.text ?? "");
        } else {
          text = String(val);
        }
        const longestLine = text
          .split("\n")
          .reduce((m, line) => Math.max(m, line.length), 0);
        if (longestLine + 3 > maxLength) {
          maxLength = longestLine + 3;
        }
      });
    }
    column.width = Math.min(maxLength, maxWidth);
  });
}

function styleBannerRow(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  lastCol: number,
  text: string,
  fillArgb: string,
  fontSize = 14,
  height = 30
) {
  ws.mergeCells(rowNum, 1, rowNum, lastCol);
  const cell = ws.getCell(rowNum, 1);
  cell.value = text;
  cell.font = { bold: true, size: fontSize, color: { argb: "FFFFFFFF" } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
  cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(rowNum).height = height;
}

function styleTableHeader(row: ExcelJS.Row, fillArgb = NAVY) {
  row.height = 30;
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function applyZebraAndBorders(row: ExcelJS.Row, index: number) {
  const fillArgb = index % 2 === 0 ? "FFFFFFFF" : ZEBRA;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "middle" };
  });
}

function styleSubtotalRow(row: ExcelJS.Row, fillArgb: string) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "middle" };
  });
}

interface MonthProductStats {
  opening: number;
  qtyIn: number;
  qtyOut: number;
  closing: number;
  closingValue: number;
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = request.nextUrl;
    const now = new Date();
    const yearParam = parseInt(searchParams.get("year") ?? "", 10);
    const year =
      Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= 2100
        ? yearParam
        : now.getFullYear();
    const selectedMonths = parseMonthsParam(searchParams.get("months"));

    const [products, categories, allTransactions] = await Promise.all([
      prisma.product.findMany({
        orderBy: [{ category: "asc" }, { name: "asc" }],
      }),
      prisma.category.findMany({
        orderBy: { name: "asc" },
      }),
      prisma.stockTransaction.findMany({
        where: { createdAt: { gte: new Date(Date.UTC(year, selectedMonths[0] - 1, 1)) } },
        include: {
          product: {
            select: { name: true, barcode: true, category: true, unitPrice: true },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    // Group products by category preserving managed category ordering
    const categoryOrder = new Map<string, number>();
    categories.forEach((c, idx) => categoryOrder.set(c.name, idx));

    const categoryNamesSet = new Set<string>(products.map((p) => p.category));
    const activeCategories = Array.from(categoryNamesSet).sort((a, b) => {
      const ia = categoryOrder.get(a) ?? 999;
      const ib = categoryOrder.get(b) ?? 999;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b);
    });

    const productsByCategory = new Map<string, typeof products>();
    for (const p of products) {
      const group = productsByCategory.get(p.category) ?? [];
      group.push(p);
      productsByCategory.set(p.category, group);
    }

    const firstMonth = selectedMonths[0];
    const lastMonth = selectedMonths[selectedMonths.length - 1];
    const statsByMonthProduct = new Map<number, Map<string, MonthProductStats>>();
    const txByMonth = new Map<number, typeof allTransactions>();
    const balance = new Map(products.map(p => [p.id, p.quantity]));

    // Walk the ledger backwards once, including later years and skipped months
    // in the balance but only emitting selected months in the report.
    let cursor = allTransactions.length - 1;
    for (const m of [...selectedMonths].reverse()) {
      const start = Date.UTC(year, m - 1, 1);
      const end = Date.UTC(year, m, 1);
      const rewind = (boundary: number) => {
        while (cursor >= 0 && allTransactions[cursor].createdAt.getTime() >= boundary) {
          const t = allTransactions[cursor--];
          balance.set(t.productId, (balance.get(t.productId) ?? 0) - t.quantityChanged);
        }
      };
      rewind(end);
      const endIndex = cursor + 1;
      rewind(start);
      const transactions = allTransactions.slice(cursor + 1, endIndex);
      txByMonth.set(m, transactions);
      const stats = new Map<string, MonthProductStats>();
      for (const p of products) {
        stats.set(p.id, {
          opening: balance.get(p.id) ?? 0, qtyIn: 0, qtyOut: 0, closing: 0, closingValue: 0,
        });
      }
      for (const t of transactions) {
        const item = stats.get(t.productId);
        if (!item) continue;
        item.qtyIn += Math.max(0, t.quantityChanged);
        item.qtyOut += Math.max(0, -t.quantityChanged);
      }
      for (const p of products) {
        const item = stats.get(p.id)!;
        item.closing = item.opening + item.qtyIn - item.qtyOut;
        item.closingValue = item.closing * Number(p.unitPrice);
      }
      statsByMonthProduct.set(m, stats);
    }

    // Workbook setup
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ScanStock Inventory";
    workbook.created = new Date();

    workbook.calcProperties.fullCalcOnLoad = true;
    const dash = workbook.addWorksheet("Dashboard", {
      views: [{ state: "frozen", ySplit: 3 }],
    });
    const detail = workbook.addWorksheet("Item Total Detail", {
      views: [{ state: "frozen", xSplit: 1, ySplit: 3 }],
    });
    // Each monthly sheet uses the same product order. Capture actual row
    // positions while writing it so the summary links survive layout changes.
    const itemRows = new Map<string, number>();
    const categoryRows = new Map<string, { first: number; last: number; subtotal: number }>();
    const monthlyCounts = new Map<number, Map<string, number>>();
    const monthlyGrandRows = new Map<number, number>();
    const hasGaps = selectedMonths.length !== lastMonth - firstMonth + 1;
    const period = selectedMonths.map(m => MONTH_SHORT[m - 1]).join(", ") + " " + year;
    const monthRef = (m: number) => `'${MONTH_SHORT[m - 1]}'!`;
    const detailRef = "'Item Total Detail'!";

    // =========================================================================
    // SHEETS 3+: Monthly Sheets (Jan..Dec as selected)
    // =========================================================================
    for (const m of selectedMonths) {
      const shortName = MONTH_SHORT[m - 1];
      const longName = MONTH_LONG[m - 1];
      const ws = workbook.addWorksheet(shortName, {
        views: [{ state: "frozen", ySplit: 3 }],
      });

      const monthTxs = txByMonth.get(m) ?? [];
      let totalInQty = 0;
      let totalOutQty = 0;
      let stockInVal = 0;
      let stockOutVal = 0;
      let monthEndVal = 0;

      const counts = new Map<string, number>();
      monthlyCounts.set(m, counts);
      for (const t of monthTxs) {
        counts.set(t.product.category, (counts.get(t.product.category) ?? 0) + 1);
        const val = Math.abs(t.quantityChanged) * Number(t.product.unitPrice);
        if (t.quantityChanged > 0) {
          totalInQty += t.quantityChanged;
          stockInVal += val;
        } else {
          totalOutQty += Math.abs(t.quantityChanged);
          stockOutVal += val;
        }
      }
      for (const p of products) {
        monthEndVal += statsByMonthProduct.get(m)?.get(p.id)?.closingValue ?? 0;
      }

      styleBannerRow(
        ws,
        1,
        11,
        `SCANSTOCK INVENTORY — ${longName} ${year}`,
        NAVY,
        14,
        30
      );
      styleBannerRow(
        ws,
        2,
        11,
        `Monthly summary by category and complete stock-in / stock-out transaction log.`,
        STEEL,
        10,
        20
      );

      // Navigation links in Row 3
      ws.getRow(3).height = 22;
      ws.mergeCells(3, 1, 3, 2);
      const navDash = ws.getCell(3, 1);
      navDash.value = { text: "← Dashboard", hyperlink: "#Dashboard!A1" };
      navDash.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, underline: true };
      navDash.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
      navDash.alignment = { vertical: "middle", horizontal: "center" };

      ws.mergeCells(3, 3, 3, 4);
      const navDetail = ws.getCell(3, 3);
      navDetail.value = { text: "Item Totals →", hyperlink: "#'Item Total Detail'!A1" };
      navDetail.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, underline: true };
      navDetail.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
      navDetail.alignment = { vertical: "middle", horizontal: "center" };

      // Performance Snapshot KPIs
      ws.mergeCells(5, 1, 5, 11);
      const snapTitle = ws.getCell(5, 1);
      snapTitle.value = `${longName} ${year} — PERFORMANCE SNAPSHOT`;
      snapTitle.font = { bold: true, size: 10, color: { argb: NAVY } };
      snapTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
      snapTitle.alignment = { vertical: "middle", indent: 1 };
      ws.getRow(5).height = 20;

      const snapItems: Array<{ label: string; value: number; fmt: string; colStart: number; colEnd: number }> = [
        { label: "TRANSACTIONS LOGGED", value: monthTxs.length, fmt: "#,##0", colStart: 1, colEnd: 2 },
        { label: "TOTAL QTY IN", value: totalInQty, fmt: "#,##0", colStart: 3, colEnd: 3 },
        { label: "TOTAL QTY OUT", value: totalOutQty, fmt: "#,##0", colStart: 4, colEnd: 4 },
        { label: "STOCK IN VALUE", value: stockInVal, fmt: "$#,##0.00", colStart: 5, colEnd: 6 },
        { label: "STOCK OUT VALUE", value: stockOutVal, fmt: "$#,##0.00", colStart: 7, colEnd: 8 },
        { label: "MONTH-END VALUE", value: monthEndVal, fmt: "$#,##0.00", colStart: 9, colEnd: 11 },
      ];
      ws.getRow(6).height = 19;
      ws.getRow(7).height = 26;
      for (const s of snapItems) {
        if (s.colEnd > s.colStart) {
          ws.mergeCells(6, s.colStart, 6, s.colEnd);
          ws.mergeCells(7, s.colStart, 7, s.colEnd);
        }
        const lc = ws.getCell(6, s.colStart);
        lc.value = s.label;
        lc.font = { bold: true, size: 8, color: { argb: "FF475569" } };
        lc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SLATE_LIGHT } };
        lc.alignment = { vertical: "middle", horizontal: "center" };
        lc.border = THIN_BORDER;

        const vc = ws.getCell(7, s.colStart);
        vc.value = s.value;
        vc.numFmt = s.fmt;
        vc.font = { bold: true, size: 12, color: { argb: NAVY } };
        vc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
        vc.alignment = { vertical: "middle", horizontal: "center" };
        vc.border = THIN_BORDER;
      }

      // Part 1: Monthly Summary by Category
      let mr = 9;
      ws.mergeCells(mr, 1, mr, 11);
      const p1 = ws.getCell(mr, 1);
      p1.value = `PART 1: ${longName} ${year} — MONTHLY STOCK SUMMARY BY CATEGORY`;
      p1.font = { bold: true, size: 10, color: { argb: NAVY } };
      p1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
      p1.alignment = { vertical: "middle", indent: 1 };
      ws.getRow(mr).height = 21;
      mr++;

      const mSubRows: number[] = [];
      activeCategories.forEach((cat, cIdx) => {
        const catProducts = productsByCategory.get(cat) ?? [];
        const bannerColor = CATEGORY_BANNER_FILLS[cIdx % CATEGORY_BANNER_FILLS.length];
        const subtotalColor = CATEGORY_SUBTOTAL_FILLS[cIdx % CATEGORY_SUBTOTAL_FILLS.length];

        styleBannerRow(
          ws,
          mr,
          11,
          `${cat.toUpperCase()} — ${longName} ${year} SUMMARY`,
          bannerColor,
          10,
          22
        );
        mr++;

        const h = ws.getRow(mr);
        h.values = [
          "Item Code",
          "Category",
          "Item Name",
          "Opening\nBalance",
          "Stock In\n(Month)",
          "Stock Out\n(Month)",
          "Closing\nBalance",
          "Unit Cost\n(USD)",
          "Closing Value\n(USD)",
          "Closing\nUnits",
          "Status",
        ];
        styleTableHeader(h);
        mr++;

        const firstR = mr;
        catProducts.forEach((p, pIdx) => {
          itemRows.set(p.id, mr);
          const st = statsByMonthProduct.get(m)?.get(p.id) ?? {
            opening: 0,
            qtyIn: 0,
            qtyOut: 0,
            closing: 0,
            closingValue: 0,
          };
          const unitsPerPack = Math.max(1, p.unitsPerBox);
          const status = getStockStatus(st.closing, p.lowStockThreshold);
          const row = ws.getRow(mr);
          row.values = [
            p.barcode,
            p.category,
            p.name,
            st.opening,
            st.qtyIn,
            st.qtyOut,
            { formula: `D${mr}+E${mr}-F${mr}` },
            Number(p.unitPrice),
            { formula: `G${mr}*H${mr}` },
            { formula: `G${mr}*${unitsPerPack}` },
            status.label,
          ];
          applyZebraAndBorders(row, pIdx);
          [4, 5, 6, 7, 10].forEach((c) => (row.getCell(c).numFmt = "#,##0"));
          [8, 9].forEach((c) => (row.getCell(c).numFmt = "$#,##0.00"));
          row.getCell(11).font = {
            bold: true,
            color: {
              argb:
                status.tone === "destructive"
                  ? "FFB91C1C"
                  : status.tone === "warning"
                    ? "FFB45309"
                    : "FF15803D",
            },
          };
          mr++;
        });

        const lastR = mr - 1;
        const sr = ws.getRow(mr);
        sr.values = [
          `SUBTOTAL — ${cat.toUpperCase()}`,
          "",
          "",
          { formula: `SUM(D${firstR}:D${lastR})` },
          { formula: `SUM(E${firstR}:E${lastR})` },
          { formula: `SUM(F${firstR}:F${lastR})` },
          { formula: `SUM(G${firstR}:G${lastR})` },
          "",
          { formula: `SUM(I${firstR}:I${lastR})` },
          { formula: `SUM(J${firstR}:J${lastR})` },
          "",
        ];
        ws.mergeCells(mr, 1, mr, 3);
        styleSubtotalRow(sr, subtotalColor);
        [4, 5, 6, 7, 10].forEach((c) => (sr.getCell(c).numFmt = "#,##0"));
        sr.getCell(9).numFmt = "$#,##0.00";
        categoryRows.set(cat, { first: firstR, last: lastR, subtotal: mr });
        mSubRows.push(mr);
        mr += 2;
      });

      if (mSubRows.length > 0) {
        monthlyGrandRows.set(m, mr);
        const gt = ws.getRow(mr);
        const sExpr = (col: string) => mSubRows.map((i) => `${col}${i}`).join("+");
        gt.values = [
          `GRAND TOTAL — ${longName} ${year}`,
          "",
          "",
          { formula: sExpr("D") },
          { formula: sExpr("E") },
          { formula: sExpr("F") },
          { formula: sExpr("G") },
          "",
          { formula: sExpr("I") },
          { formula: sExpr("J") },
          "",
        ];
        ws.mergeCells(mr, 1, mr, 3);
        styleSubtotalRow(gt, GRAND_FILL);
        [4, 5, 6, 7, 10].forEach((c) => (gt.getCell(c).numFmt = "#,##0"));
        gt.getCell(9).numFmt = "$#,##0.00";
        mr += 2;
      }

      // Part 2: Stock Movement Log for this month
      ws.mergeCells(mr, 1, mr, 10);
      const p2 = ws.getCell(mr, 1);
      p2.value = `PART 2: ${longName} ${year} — STOCK MOVEMENT LOG (${monthTxs.length} Transactions)`;
      p2.font = { bold: true, size: 10, color: { argb: NAVY } };
      p2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
      p2.alignment = { vertical: "middle", indent: 1 };
      ws.getRow(mr).height = 21;
      mr++;

      const logHdr = ws.getRow(mr);
      logHdr.values = [
        "Date / Time",
        "Barcode / SKU",
        "Product Name",
        "Category",
        "Action",
        "Qty In",
        "Qty Out",
        "Unit Price\n(USD)",
        "Total Value\n(USD)",
        "Note / Remarks",
      ];
      styleTableHeader(logHdr, STEEL);
      mr++;

      if (monthTxs.length === 0) {
        ws.mergeCells(mr, 1, mr, 10);
        const empty = ws.getCell(mr, 1);
        empty.value = `No stock movements recorded in ${shortName} ${year}.`;
        empty.font = { italic: true, color: { argb: "FF64748B" } };
        empty.alignment = { horizontal: "center", vertical: "middle" };
        empty.border = THIN_BORDER;
        ws.getRow(mr).height = 24;
      } else {
        const logStart = mr;
        monthTxs.forEach((tx, tIdx) => {
          const unitPrice = Number(tx.product.unitPrice);
          const qIn = tx.quantityChanged > 0 ? tx.quantityChanged : 0;
          const qOut = tx.quantityChanged < 0 ? Math.abs(tx.quantityChanged) : 0;
          const row = ws.getRow(mr);
          row.values = [
            tx.createdAt,
            tx.pieceBarcode ?? tx.product.barcode,
            tx.product.name,
            tx.product.category,
            tx.type,
            qIn,
            qOut,
            unitPrice,
            { formula: `(F${mr}+G${mr})*H${mr}` },
            tx.note ?? "",
          ];
          applyZebraAndBorders(row, tIdx);
          row.getCell(1).numFmt = "yyyy-mm-dd hh:mm";
          [6, 7].forEach((c) => (row.getCell(c).numFmt = "#,##0"));
          [8, 9].forEach((c) => (row.getCell(c).numFmt = "$#,##0.00"));
          row.getCell(5).font = {
            bold: true,
            color: { argb: tx.type === "IN" ? "FF15803D" : "FFB91C1C" },
          };
          mr++;
        });
        const logEnd = mr - 1;
        const logTot = ws.getRow(mr);
        logTot.values = [
          `${shortName.toUpperCase()} LOG TOTAL`,
          "",
          "",
          "",
          "",
          { formula: `SUM(F${logStart}:F${logEnd})` },
          { formula: `SUM(G${logStart}:G${logEnd})` },
          "",
          { formula: `SUM(I${logStart}:I${logEnd})` },
          "",
        ];
        ws.mergeCells(mr, 1, mr, 5);
        styleSubtotalRow(logTot, GRAND_FILL);
        [6, 7].forEach((c) => (logTot.getCell(c).numFmt = "#,##0"));
        logTot.getCell(9).numFmt = "$#,##0.00";
      }

      autoFitColumns(ws, 11, 30);
    }

    const detailWidth = hasGaps ? 18 : 17;
    const groups: { first: number; subtotal: number }[] = [];
    styleBannerRow(
      detail,
      1,
      detailWidth,
      `SCANSTOCK INVENTORY — ${year} ITEM TOTAL DETAIL & REPLENISHMENT PLAN`,
      NAVY,
      14,
      30
    );
    styleBannerRow(
      detail,
      2,
      detailWidth,
      `Movement for ${period}. Yellow inputs affect this workbook only.${hasGaps ? " Column R adds net movement from skipped months." : ""}`,
      STEEL,
      10,
      20
    );

    const backCell = detail.getCell(3, 1);
    backCell.value = { text: "← Back to Dashboard", hyperlink: "#Dashboard!A1" };
    backCell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, underline: true };
    backCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    backCell.alignment = { vertical: "middle", horizontal: "center" };
    detail.mergeCells(3, 1, 3, 2);
    detail.getRow(3).height = 22;

    let dr = 5;
    const subtotalRows: number[] = [];

    activeCategories.forEach((cat, cIdx) => {
      const catProducts = productsByCategory.get(cat) ?? [];
      const bannerColor = CATEGORY_BANNER_FILLS[cIdx % CATEGORY_BANNER_FILLS.length];
      const subtotalColor = CATEGORY_SUBTOTAL_FILLS[cIdx % CATEGORY_SUBTOTAL_FILLS.length];

      styleBannerRow(
        detail,
        dr,
        detailWidth,
        `CATEGORY ${cIdx + 1}: ${cat.toUpperCase()} (${catProducts.length} Active SKUs)`,
        bannerColor,
        11,
        24
      );
      dr++;

      const hdr = detail.getRow(dr);
      hdr.values = [
        "Item Code",
        "Category",
        "Item Name",
        "Unit",
        "Units /\nPack",
        "Unit Cost\n(USD)",
        `Opening Stock\n(${MONTH_SHORT[firstMonth - 1]})`,
        "Total Stock In",
        "Total Stock Out",
        "Closing Balance\n(Qty)",
        "Total Individual\nUnits",
        "Closing Value\n(USD)",
        "Reorder\nLevel",
        "Target Par\nLevel",
        "Stock Status",
        "Suggested\nReorder Qty",
        "Est. Reorder\nCost (USD)",
      ];
      if (hasGaps) hdr.getCell(18).value = "Skipped months\nNet change";
      styleTableHeader(hdr);
      dr++;

      const firstItemRow = dr;
      catProducts.forEach((p, pIdx) => {
        const unitPrice = Number(p.unitPrice);
        const unitsPerPack = Math.max(1, p.unitsPerBox);
        const opening = statsByMonthProduct.get(firstMonth)?.get(p.id)?.opening ?? 0;
        const closing = statsByMonthProduct.get(lastMonth)?.get(p.id)?.closing ?? 0;
        let sumIn = 0;
        let sumOut = 0;
        for (const m of selectedMonths) {
          const st = statsByMonthProduct.get(m)?.get(p.id);
          sumIn += st?.qtyIn ?? 0;
          sumOut += st?.qtyOut ?? 0;
        }
        const monthRow = itemRows.get(p.id)!;
        // Carry the prior closing balance forward, including the net change
        // between nonconsecutive tabs. Only the first opening is an input.
        selectedMonths.forEach((m, index) => {
          const monthly = workbook.getWorksheet(MONTH_SHORT[m - 1])!.getRow(monthRow);
          const previous = selectedMonths[index - 1];
          const start = statsByMonthProduct.get(m)!.get(p.id)!.opening;
          const skipped = previous ? start - statsByMonthProduct.get(previous)!.get(p.id)!.closing : 0;
          const base = previous ? monthRef(previous) + "G" + monthRow : detailRef + "G" + dr;
          monthly.getCell(4).value = { formula: skipped ? `${base}+(${skipped})` : base, result: start };
          monthly.getCell(8).value = { formula: detailRef + "F" + dr, result: unitPrice };
          monthly.getCell(10).value = { formula: `G${monthRow}*${detailRef}E${dr}` };
        });
        const movement = (col: string, result: number) => ({
          formula: selectedMonths.map(m => monthRef(m) + col + monthRow).join("+"),
          result,
        });
        const status = getStockStatus(closing, p.lowStockThreshold);
        const targetPar = getTargetParLevel(p.lowStockThreshold);

        const row = detail.getRow(dr);
        row.values = [
          p.barcode,
          p.category,
          p.name,
          p.unitType || "pcs",
          unitsPerPack,
          unitPrice,
          opening,
          movement("E", sumIn),
          movement("F", sumOut),
          { formula: `G${dr}+H${dr}-I${dr}` + (hasGaps ? `+R${dr}` : ""), result: closing },
          { formula: `J${dr}*E${dr}` },
          { formula: `J${dr}*F${dr}` },
          p.lowStockThreshold,
          targetPar,
          {
            formula: `IF(J${dr}<=0,"Out of Stock",IF(J${dr}<=M${dr},"Low Stock","In Stock"))`,
            result: status.label,
          },
          { formula: `IF(J${dr}<=M${dr},MAX(0,N${dr}-J${dr}),0)` },
          { formula: `P${dr}*F${dr}` },
        ];
        if (hasGaps) row.getCell(18).value = closing - opening - sumIn + sumOut;
        applyZebraAndBorders(row, pIdx);
        for (const col of [5, 6, 7, 13, 14]) {
          row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2CC" } };
        }
        row.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(6).numFmt = "$#,##0.00";
        [5, 7, 8, 9, 10, 11, 13, 14, 16].forEach((c) => (row.getCell(c).numFmt = "#,##0"));
        [12, 17].forEach((c) => (row.getCell(c).numFmt = "$#,##0.00"));
        row.getCell(15).font = { bold: true, color: { argb: "FF15803D" } };
        dr++;
      });

      const lastItemRow = dr - 1;
      const subRow = detail.getRow(dr);
      subRow.values = [
        `SUBTOTAL — ${cat.toUpperCase()}`,
        "",
        "",
        "",
        "",
        "",
        { formula: `SUM(G${firstItemRow}:G${lastItemRow})` },
        { formula: `SUM(H${firstItemRow}:H${lastItemRow})` },
        { formula: `SUM(I${firstItemRow}:I${lastItemRow})` },
        { formula: `SUM(J${firstItemRow}:J${lastItemRow})` },
        { formula: `SUM(K${firstItemRow}:K${lastItemRow})` },
        { formula: `SUM(L${firstItemRow}:L${lastItemRow})` },
        "",
        "",
        "",
        { formula: `SUM(P${firstItemRow}:P${lastItemRow})` },
        { formula: `SUM(Q${firstItemRow}:Q${lastItemRow})` },
      ];
      if (hasGaps) subRow.getCell(18).value = { formula: `SUM(R${firstItemRow}:R${lastItemRow})` };
      detail.mergeCells(dr, 1, dr, 6);
      styleSubtotalRow(subRow, subtotalColor);
      [7, 8, 9, 10, 11, 16].forEach((c) => (subRow.getCell(c).numFmt = "#,##0"));
      [12, 17].forEach((c) => (subRow.getCell(c).numFmt = "$#,##0.00"));
      detail.addConditionalFormatting({
        ref: `O${firstItemRow}:O${lastItemRow}`,
        rules: ["Out of Stock", "Low Stock"].map((label, i) => ({
          type: "expression" as const,
          priority: cIdx * 2 + i + 1,
          formulae: [`O${firstItemRow}="${label}"`],
          style: { font: { color: { argb: i ? "FFB45309" : "FFB91C1C" } } },
        })),
      });
      groups.push({ first: firstItemRow, subtotal: dr });
      subtotalRows.push(dr);
      dr += 2;
    });

    if (subtotalRows.length > 0) {
      const grand = detail.getRow(dr);
      const sumExpr = (col: string) =>
        subtotalRows.map((rowIdx) => `${col}${rowIdx}`).join("+");
      grand.values = [
        `GRAND TOTAL — ALL ${year} CATEGORIES`,
        "",
        "",
        "",
        "",
        "",
        { formula: sumExpr("G") },
        { formula: sumExpr("H") },
        { formula: sumExpr("I") },
        { formula: sumExpr("J") },
        { formula: sumExpr("K") },
        { formula: sumExpr("L") },
        "",
        "",
        "",
        { formula: sumExpr("P") },
        { formula: sumExpr("Q") },
      ];
      detail.mergeCells(dr, 1, dr, 6);
      if (hasGaps) grand.getCell(18).value = { formula: sumExpr("R") };
      styleSubtotalRow(grand, GRAND_FILL);
      grand.height = 26;
      [7, 8, 9, 10, 11, 16].forEach((c) => (grand.getCell(c).numFmt = "#,##0"));
      [12, 17].forEach((c) => (grand.getCell(c).numFmt = "$#,##0.00"));
    }


    const count = activeCategories.length;
    const width = Math.max(11, count + 4);
    const totalRow = 10 + count;
    const overview = totalRow + 2;
    const firstMonthRow = overview + 2;
    const endMonthRow = firstMonthRow + selectedMonths.length - 1;
    const link = (cell: ExcelJS.Cell, text: string, target: string) => {
      cell.value = { text, hyperlink: "#" + target };
      cell.font = { bold: true, underline: true, color: { argb: "FF1D4ED8" } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    };
    const formatRow = (row: ExcelJS.Row, money: number[]) => {
      row.eachCell((cell, col) => {
        if (col > 1) cell.numFmt = money.includes(col) ? "$#,##0.00" : "#,##0";
      });
    };
    const sumRange = (col: string, start: number, end: number) =>
      start > end ? 0 : { formula: `SUM(${col}${start}:${col}${end})` };

    styleBannerRow(dash, 1, width, `SCANSTOCK INVENTORY — ${year} EXECUTIVE DASHBOARD`, NAVY, 15, 32);
    styleBannerRow(dash, 2, width, `${period} · In/out covers selected months. Balances include all activity through ${MONTH_SHORT[lastMonth - 1]}.`, STEEL, 10, 22);
    dash.getRow(3).height = 24;
    dash.mergeCells("A3:B3");
    link(dash.getCell("A3"), "Item Total Detail →", detailRef + "A1");
    dash.mergeCells("C3:D3");
    link(dash.getCell("C3"), "Monthly overview ↓", "Dashboard!A" + overview);

    const metrics = [
      ["Active SKUs", "B"], ["Opening value", "J"], ["Closing qty", "F"],
      ["Closing value", "H"], ["Items to reorder", "K"], ["Reorder budget", "I"],
    ];
    metrics.forEach(([label, col], i) => {
      const heading = dash.getCell(5, i + 1);
      heading.value = label;
      heading.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SLATE_LIGHT } };
      const value = dash.getCell(6, i + 1);
      value.value = { formula: col + totalRow };
      value.numFmt = ["J", "H", "I"].includes(col) ? "$#,##0.00" : "#,##0";
      for (const cell of [heading, value]) {
        cell.font = { bold: true, size: cell === heading ? 10 : 13, color: { argb: NAVY } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = THIN_BORDER;
      }
    });
    dash.getRow(5).height = 30;
    dash.getRow(6).height = 28;
    styleBannerRow(dash, 8, 11, "1. Inventory & replenishment · Select a category for item details", STEEL, 11, 24);
    dash.getRow(9).values = [
      "Category", "SKUs", "Opening qty", "Stock in", "Stock out", "Closing qty",
      "Individual units", "Closing value", "Reorder cost", "Opening value", "Items to reorder",
    ];
    styleTableHeader(dash.getRow(9));
    groups.forEach(({ first, subtotal }, i) => {
      const row = dash.getRow(10 + i);
      const range = (col: string) => `${detailRef}${col}${first}:${col}${subtotal - 1}`;
      row.values = [
        activeCategories[i], { formula: `COUNTA(${range("A")})` },
        ...Array.from("GHIJKLQ", col => ({ formula: detailRef + col + subtotal })),
        { formula: `SUMPRODUCT(${range("G")},${range("F")})` },
        { formula: `COUNTIF(${range("P")},">0")` },
      ];
      applyZebraAndBorders(row, i);
      link(row.getCell(1), activeCategories[i], detailRef + "A" + (first - 2));
      formatRow(row, [8, 9, 10]);
    });
    const total = dash.getRow(totalRow);
    total.values = ["TOTAL", ...Array.from("BCDEFGHIJK", col => sumRange(col, 10, totalRow - 1))];
    styleSubtotalRow(total, GRAND_FILL);
    formatRow(total, [8, 9, 10]);

    styleBannerRow(dash, overview, width, "2. Monthly valuation (USD) · Select a month to open its sheet", STEEL, 11, 24);
    const header = dash.getRow(overview + 1);
    header.values = ["Month", ...activeCategories, "Total value", "Stock in", "Stock out"];
    styleTableHeader(header);
    const moneyCols = Array.from({ length: count + 1 }, (_, i) => i + 2);
    const monthLink = (row: ExcelJS.Row, m: number) =>
      link(row.getCell(1), MONTH_SHORT[m - 1] + " " + year, monthRef(m) + "A1");
    selectedMonths.forEach((m, i) => {
      const row = dash.getRow(firstMonthRow + i);
      const ref = monthRef(m);
      const last = dash.getColumn(count + 1).letter;
      const grand = monthlyGrandRows.get(m);
      row.values = [
        "Month", ...activeCategories.map(cat => ({ formula: ref + "I" + categoryRows.get(cat)!.subtotal })),
        count ? { formula: `SUM(B${row.number}:${last}${row.number})` } : 0,
        grand ? { formula: ref + "E" + grand } : 0,
        grand ? { formula: ref + "F" + grand } : 0,
      ];
      applyZebraAndBorders(row, i);
      monthLink(row, m);
      formatRow(row, moneyCols);
    });
    const end = dash.getRow(endMonthRow + 1);
    end.values = [
      "Period end / total",
      ...moneyCols.map(c => ({ formula: dash.getColumn(c).letter + endMonthRow })),
      ...[count + 3, count + 4].map(c => sumRange(dash.getColumn(c).letter, firstMonthRow, endMonthRow)),
    ];
    styleSubtotalRow(end, GRAND_FILL);
    formatRow(end, moneyCols);

    activeCategories.forEach((cat, i) => {
      const top = endMonthRow + 3 + i * (selectedMonths.length + 4);
      const first = top + 2;
      const last = first + selectedMonths.length - 1;
      const source = categoryRows.get(cat)!;
      const detailTarget = detailRef + "A" + (groups[i].first - 2);
      link(dash.getCell(3, 5 + i), cat + " ↓", "Dashboard!A" + top);
      link(detail.getCell(3, 3 + i), cat, detailTarget);
      styleBannerRow(dash, top, 6, cat + " — Monthly movement", CATEGORY_BANNER_FILLS[i % CATEGORY_BANNER_FILLS.length], 11, 24);
      link(dash.getCell(top, 7), "View items →", detailTarget);
      link(dash.getCell(top, 8), "Top ↑", "Dashboard!A1");
      const hdr = dash.getRow(top + 1);
      hdr.values = ["Month", "Transactions", "Opening qty", "Stock in", "Stock out", "Closing qty", "Stock out (USD)", "Closing value"];
      styleTableHeader(hdr);
      selectedMonths.forEach((m, idx) => {
        const row = dash.getRow(first + idx);
        const ref = monthRef(m);
        const range = (col: string) => `${ref}${col}${source.first}:${col}${source.last}`;
        row.values = [
          "Month", monthlyCounts.get(m)?.get(cat) ?? 0,
          ...Array.from("DEFG", col => ({ formula: ref + col + source.subtotal })),
          { formula: `SUMPRODUCT(${range("F")},${range("H")})` },
          { formula: ref + "I" + source.subtotal },
        ];
        applyZebraAndBorders(row, idx);
        monthLink(row, m);
        formatRow(row, [7, 8]);
      });
      const sub = dash.getRow(last + 1);
      sub.values = [
        "Period end / total", sumRange("B", first, last), { formula: "C" + first },
        sumRange("D", first, last), sumRange("E", first, last), { formula: "F" + last },
        sumRange("G", first, last), { formula: "H" + last },
      ];
      styleSubtotalRow(sub, CATEGORY_SUBTOTAL_FILLS[i % CATEGORY_SUBTOTAL_FILLS.length]);
      formatRow(sub, [7, 8]);
    });
    autoFitColumns(dash, 16, 32);
    dash.getColumn(1).width = Math.max(22, dash.getColumn(1).width ?? 0);
    autoFitColumns(detail, 14, 36);
    detail.getColumn(1).width = Math.max(18, detail.getColumn(1).width ?? 0);

    const buffer = await workbook.xlsx.writeBuffer();
    const suffix =
      selectedMonths.length === 12
        ? "full-year"
        : selectedMonths.length === 1
          ? MONTH_SHORT[selectedMonths[0] - 1]
          : `${selectedMonths.length}months`;
    const filename = `inventory-report-${year}-${suffix}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Excel export error:", error);
    return NextResponse.json(
      { error: "Failed to generate Excel inventory report." },
      { status: 500 }
    );
  }
}
