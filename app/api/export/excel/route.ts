import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStockStatus } from "@/lib/types";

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
        // Ignore wide merged title banner cells
        if (cell.isMerged && Number(cell.row) <= 2) return;
        const val = cell.value;
        let text = "";
        if (val === null || val === undefined) {
          text = "";
        } else if (val instanceof Date) {
          text = "2026-12-31 23:59";
        } else if (typeof val === "object" && "result" in val && val.result !== undefined) {
          text = String(val.result);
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
    for (const cat of activeCategories) {
      productsByCategory.set(
        cat,
        products.filter((p) => p.category === cat)
      );
    }

    // Reconstruct per-month opening/in/out/closing balances for the target year
    // Working backwards from current product.quantity using transactions after monthEnd
    const statsByMonthProduct = new Map<number, Map<string, MonthProductStats>>();
    const txByMonth = new Map<number, typeof allTransactions>();

    for (let m = 1; m <= 12; m++) {
      const monthStart = new Date(Date.UTC(year, m - 1, 1, 0, 0, 0, 0));
      const monthEnd = new Date(Date.UTC(year, m, 0, 23, 59, 59, 999));

      const monthTxs = allTransactions.filter(
        (t) => t.createdAt >= monthStart && t.createdAt <= monthEnd
      );
      txByMonth.set(m, monthTxs);

      const postMonthDelta = new Map<string, number>();
      for (const t of allTransactions) {
        if (t.createdAt > monthEnd) {
          postMonthDelta.set(
            t.productId,
            (postMonthDelta.get(t.productId) ?? 0) + t.quantityChanged
          );
        }
      }

      const monthInMap = new Map<string, number>();
      const monthOutMap = new Map<string, number>();
      for (const t of monthTxs) {
        if (t.quantityChanged > 0) {
          monthInMap.set(
            t.productId,
            (monthInMap.get(t.productId) ?? 0) + t.quantityChanged
          );
        } else if (t.quantityChanged < 0) {
          monthOutMap.set(
            t.productId,
            (monthOutMap.get(t.productId) ?? 0) + Math.abs(t.quantityChanged)
          );
        }
      }

      const pMap = new Map<string, MonthProductStats>();
      for (const p of products) {
        const closing = p.quantity - (postMonthDelta.get(p.id) ?? 0);
        const qtyIn = monthInMap.get(p.id) ?? 0;
        const qtyOut = monthOutMap.get(p.id) ?? 0;
        const opening = closing - qtyIn + qtyOut;
        pMap.set(p.id, {
          opening,
          qtyIn,
          qtyOut,
          closing,
          closingValue: closing * Number(p.unitPrice),
        });
      }
      statsByMonthProduct.set(m, pMap);
    }

    const firstMonth = selectedMonths[0];
    const lastMonth = selectedMonths[selectedMonths.length - 1];

    // Workbook setup
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ScanStock Inventory";
    workbook.created = new Date();

    // =========================================================================
    // SHEET 1: Dashboard
    // =========================================================================
    const dash = workbook.addWorksheet("Dashboard", {
      views: [{ state: "frozen", ySplit: 3 }],
    });

    const dashCols = Math.max(8, activeCategories.length + 4);
    styleBannerRow(
      dash,
      1,
      dashCols,
      `SCANSTOCK INVENTORY — ${year} EXECUTIVE DASHBOARD`,
      NAVY,
      15,
      32
    );
    styleBannerRow(
      dash,
      2,
      dashCols,
      `Selected Period: ${selectedMonths.map((m) => MONTH_SHORT[m - 1]).join(", ")} ${year}. Click any Month link below to jump directly to its sheet.`,
      STEEL,
      10,
      22
    );

    // Quick-jump bar in row 3
    dash.getRow(3).height = 22;
    const itemJump = dash.getCell(3, 1);
    itemJump.value = {
      text: "Item Total Detail →",
      hyperlink: "#'Item Total Detail'!A1",
    };
    itemJump.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, underline: true };
    itemJump.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
    itemJump.alignment = { vertical: "middle", horizontal: "center" };
    dash.mergeCells(3, 1, 3, 2);

    // Compute Executive KPIs across selected period
    let kpiOpeningVal = 0;
    let kpiCurrentQty = 0;
    let kpiCurrentVal = 0;
    let kpiReorderCount = 0;
    let kpiReorderBudget = 0;

    for (const p of products) {
      const unitPrice = Number(p.unitPrice);
      const firstStats = statsByMonthProduct.get(firstMonth)?.get(p.id);
      const lastStats = statsByMonthProduct.get(lastMonth)?.get(p.id);
      kpiOpeningVal += (firstStats?.opening ?? p.quantity) * unitPrice;
      kpiCurrentQty += lastStats?.closing ?? p.quantity;
      kpiCurrentVal += (lastStats?.closing ?? p.quantity) * unitPrice;
      const targetPar = Math.max(p.lowStockThreshold * 2, 10);
      if (p.quantity <= p.lowStockThreshold) {
        kpiReorderCount += 1;
        kpiReorderBudget += Math.max(0, targetPar - p.quantity) * unitPrice;
      }
    }

    const kpis: Array<{ label: string; value: number; fmt: string }> = [
      { label: "ACTIVE SKUs", value: products.length, fmt: "#,##0" },
      { label: `${MONTH_SHORT[firstMonth - 1].toUpperCase()} OPENING VALUE`, value: kpiOpeningVal, fmt: "$#,##0.00" },
      { label: "CLOSING STOCK (QTY)", value: kpiCurrentQty, fmt: "#,##0" },
      { label: "CLOSING STOCK VALUE", value: kpiCurrentVal, fmt: "$#,##0.00" },
      { label: "ITEMS TO REORDER", value: kpiReorderCount, fmt: "#,##0" },
      { label: "EST. REORDER BUDGET", value: kpiReorderBudget, fmt: "$#,##0.00" },
    ];

    dash.getRow(5).height = 20;
    dash.getRow(6).height = 28;
    kpis.forEach((kpi, idx) => {
      const col = idx + 1;
      const labelCell = dash.getCell(5, col);
      labelCell.value = kpi.label;
      labelCell.font = { bold: true, size: 9, color: { argb: "FF475569" } };
      labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SLATE_LIGHT } };
      labelCell.alignment = { horizontal: "center", vertical: "middle" };
      labelCell.border = THIN_BORDER;

      const valCell = dash.getCell(6, col);
      valCell.value = kpi.value;
      valCell.numFmt = kpi.fmt;
      valCell.font = { bold: true, size: 13, color: { argb: NAVY } };
      valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
      valCell.alignment = { horizontal: "center", vertical: "middle" };
      valCell.border = THIN_BORDER;
    });

    // Section 1: Category Summary
    dash.mergeCells(8, 1, 8, 8);
    const sec1 = dash.getCell(8, 1);
    sec1.value = `1. ${year} INVENTORY SUMMARY & REPLENISHMENT BY CATEGORY`;
    sec1.font = { bold: true, size: 11, color: { argb: NAVY } };
    sec1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
    sec1.alignment = { vertical: "middle", indent: 1 };
    dash.getRow(8).height = 22;

    const catHeaderRow = dash.getRow(9);
    catHeaderRow.values = [
      "Category",
      "SKUs",
      `Opening Qty\n(${MONTH_SHORT[firstMonth - 1]})`,
      "Total In",
      "Total Out",
      "Closing Qty",
      "Closing Value\n(USD)",
      "Est. Reorder\nCost (USD)",
    ];
    styleTableHeader(catHeaderRow);

    let r = 10;
    activeCategories.forEach((cat, idx) => {
      const catProducts = productsByCategory.get(cat) ?? [];
      let openingQty = 0;
      let totalIn = 0;
      let totalOut = 0;
      let closingQty = 0;
      let closingVal = 0;
      let reorderCost = 0;

      for (const p of catProducts) {
        const unitPrice = Number(p.unitPrice);
        openingQty += statsByMonthProduct.get(firstMonth)?.get(p.id)?.opening ?? 0;
        closingQty += statsByMonthProduct.get(lastMonth)?.get(p.id)?.closing ?? 0;
        closingVal += (statsByMonthProduct.get(lastMonth)?.get(p.id)?.closing ?? 0) * unitPrice;
        for (const m of selectedMonths) {
          const st = statsByMonthProduct.get(m)?.get(p.id);
          totalIn += st?.qtyIn ?? 0;
          totalOut += st?.qtyOut ?? 0;
        }
        const targetPar = Math.max(p.lowStockThreshold * 2, 10);
        if (p.quantity <= p.lowStockThreshold) {
          reorderCost += Math.max(0, targetPar - p.quantity) * unitPrice;
        }
      }

      const row = dash.getRow(r);
      row.values = [cat, catProducts.length, openingQty, totalIn, totalOut, closingQty, closingVal, reorderCost];
      applyZebraAndBorders(row, idx);
      row.getCell(1).font = { bold: true };
      [2, 3, 4, 5, 6].forEach((c) => (row.getCell(c).numFmt = "#,##0"));
      [7, 8].forEach((c) => (row.getCell(c).numFmt = "$#,##0.00"));
      r++;
    });

    const catTotalRow = dash.getRow(r);
    if (activeCategories.length > 0) {
      catTotalRow.values = [
        "TOTAL",
        { formula: `SUM(B10:B${r - 1})` },
        { formula: `SUM(C10:C${r - 1})` },
        { formula: `SUM(D10:D${r - 1})` },
        { formula: `SUM(E10:E${r - 1})` },
        { formula: `SUM(F10:F${r - 1})` },
        { formula: `SUM(G10:G${r - 1})` },
        { formula: `SUM(H10:H${r - 1})` },
      ];
    } else {
      catTotalRow.values = ["TOTAL", 0, 0, 0, 0, 0, 0, 0];
    }
    styleSubtotalRow(catTotalRow, GRAND_FILL);
    [2, 3, 4, 5, 6].forEach((c) => (catTotalRow.getCell(c).numFmt = "#,##0"));
    [7, 8].forEach((c) => (catTotalRow.getCell(c).numFmt = "$#,##0.00"));

    // Section 2: Side-by-Side Monthly Valuation by Category
    const sec2Row = r + 2;
    const monthTableCols = activeCategories.length + 4;
    dash.mergeCells(sec2Row, 1, sec2Row, monthTableCols);
    const sec2 = dash.getCell(sec2Row, 1);
    sec2.value = `2. ${year} MONTHLY INVENTORY VALUATION BY CATEGORY — SIDE-BY-SIDE (CLICK MONTH TO OPEN)`;
    sec2.font = { bold: true, size: 11, color: { argb: NAVY } };
    sec2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
    sec2.alignment = { vertical: "middle", indent: 1 };
    dash.getRow(sec2Row).height = 22;

    const mHeader = dash.getRow(sec2Row + 1);
    mHeader.values = [
      "Month",
      ...activeCategories.map((c) => `${c}\nValue (USD)`),
      "Total Value\n(USD)",
      "Total Qty\nIn",
      "Total Qty\nOut",
    ];
    styleTableHeader(mHeader);

    const mStartDataRow = sec2Row + 2;
    selectedMonths.forEach((m, idx) => {
      const mRow = dash.getRow(mStartDataRow + idx);
      const mName = `${MONTH_SHORT[m - 1]} ${year}`;
      let totalVal = 0;
      let totalIn = 0;
      let totalOut = 0;

      const catVals = activeCategories.map((cat) => {
        const catProducts = productsByCategory.get(cat) ?? [];
        let val = 0;
        for (const p of catProducts) {
          const st = statsByMonthProduct.get(m)?.get(p.id);
          val += st?.closingValue ?? 0;
          totalIn += st?.qtyIn ?? 0;
          totalOut += st?.qtyOut ?? 0;
        }
        totalVal += val;
        return val;
      });

      mRow.values = [
        { text: mName, hyperlink: `#'${MONTH_SHORT[m - 1]}'!A1` },
        ...catVals,
        totalVal,
        totalIn,
        totalOut,
      ];
      applyZebraAndBorders(mRow, idx);
      mRow.getCell(1).font = { bold: true, color: { argb: "FF1D4ED8" }, underline: true };
      for (let c = 2; c <= activeCategories.length + 2; c++) {
        mRow.getCell(c).numFmt = "$#,##0.00";
      }
      mRow.getCell(activeCategories.length + 3).numFmt = "#,##0";
      mRow.getCell(activeCategories.length + 4).numFmt = "#,##0";
    });

    const mEndDataRow = mStartDataRow + selectedMonths.length - 1;
    const mTotalRow = dash.getRow(mEndDataRow + 1);
    const totalValues: (string | number | { formula: string })[] = ["PERIOD TOTAL / END"];
    for (let c = 2; c <= activeCategories.length + 2; c++) {
      const colLetter = dash.getColumn(c).letter;
      totalValues.push({ formula: `${colLetter}${mEndDataRow}` });
    }
    const inLetter = dash.getColumn(activeCategories.length + 3).letter;
    const outLetter = dash.getColumn(activeCategories.length + 4).letter;
    totalValues.push({ formula: `SUM(${inLetter}${mStartDataRow}:${inLetter}${mEndDataRow})` });
    totalValues.push({ formula: `SUM(${outLetter}${mStartDataRow}:${outLetter}${mEndDataRow})` });
    mTotalRow.values = totalValues;
    styleSubtotalRow(mTotalRow, GRAND_FILL);
    for (let c = 2; c <= activeCategories.length + 2; c++) {
      mTotalRow.getCell(c).numFmt = "$#,##0.00";
    }
    mTotalRow.getCell(activeCategories.length + 3).numFmt = "#,##0";
    mTotalRow.getCell(activeCategories.length + 4).numFmt = "#,##0";

    autoFitColumns(dash, 13, 30);

    // =========================================================================
    // SHEET 2: Item Total Detail
    // =========================================================================
    const detail = workbook.addWorksheet("Item Total Detail", {
      views: [{ state: "frozen", ySplit: 3 }],
    });

    styleBannerRow(
      detail,
      1,
      13,
      `SCANSTOCK INVENTORY — ${year} ITEM TOTAL DETAIL & REPLENISHMENT PLAN`,
      NAVY,
      14,
      30
    );
    styleBannerRow(
      detail,
      2,
      13,
      `Showing movement across ${selectedMonths.map((m) => MONTH_SHORT[m - 1]).join(", ")} ${year}. Grouped by category with automatic subtotals.`,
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
        13,
        `CATEGORY ${cIdx + 1}: ${cat.toUpperCase()} (${catProducts.length} Active SKUs)`,
        bannerColor,
        11,
        24
      );
      dr++;

      const hdr = detail.getRow(dr);
      hdr.values = [
        "Barcode / SKU",
        "Category",
        "Product Name",
        "Unit Price\n(USD)",
        `Opening Stock\n(${MONTH_SHORT[firstMonth - 1]})`,
        "Total Stock In",
        "Total Stock Out",
        "Closing Balance\n(Qty)",
        "Closing Value\n(USD)",
        "Low Stock\nThreshold",
        "Stock Status",
        "Suggested\nReorder Qty",
        "Est. Reorder\nCost (USD)",
      ];
      styleTableHeader(hdr);
      dr++;

      const firstItemRow = dr;
      catProducts.forEach((p, pIdx) => {
        const unitPrice = Number(p.unitPrice);
        const opening = statsByMonthProduct.get(firstMonth)?.get(p.id)?.opening ?? 0;
        const closing = statsByMonthProduct.get(lastMonth)?.get(p.id)?.closing ?? 0;
        let sumIn = 0;
        let sumOut = 0;
        for (const m of selectedMonths) {
          const st = statsByMonthProduct.get(m)?.get(p.id);
          sumIn += st?.qtyIn ?? 0;
          sumOut += st?.qtyOut ?? 0;
        }
        const status = getStockStatus(closing, p.lowStockThreshold);
        const targetPar = Math.max(p.lowStockThreshold * 2, 10);
        const reorderQty =
          closing <= p.lowStockThreshold ? Math.max(0, targetPar - closing) : 0;

        const row = detail.getRow(dr);
        row.values = [
          p.barcode,
          p.category,
          p.name,
          unitPrice,
          opening,
          sumIn,
          sumOut,
          { formula: `E${dr}+F${dr}-G${dr}` },
          { formula: `H${dr}*D${dr}` },
          p.lowStockThreshold,
          status.label,
          reorderQty,
          { formula: `L${dr}*D${dr}` },
        ];
        applyZebraAndBorders(row, pIdx);
        row.getCell(4).numFmt = "$#,##0.00";
        [5, 6, 7, 8, 10, 12].forEach((c) => (row.getCell(c).numFmt = "#,##0"));
        [9, 13].forEach((c) => (row.getCell(c).numFmt = "$#,##0.00"));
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
        dr++;
      });

      const lastItemRow = dr - 1;
      const subRow = detail.getRow(dr);
      subRow.values = [
        `SUBTOTAL — ${cat.toUpperCase()}`,
        "",
        "",
        "",
        { formula: `SUM(E${firstItemRow}:E${lastItemRow})` },
        { formula: `SUM(F${firstItemRow}:F${lastItemRow})` },
        { formula: `SUM(G${firstItemRow}:G${lastItemRow})` },
        { formula: `SUM(H${firstItemRow}:H${lastItemRow})` },
        { formula: `SUM(I${firstItemRow}:I${lastItemRow})` },
        "",
        "",
        { formula: `SUM(L${firstItemRow}:L${lastItemRow})` },
        { formula: `SUM(M${firstItemRow}:M${lastItemRow})` },
      ];
      detail.mergeCells(dr, 1, dr, 4);
      styleSubtotalRow(subRow, subtotalColor);
      [5, 6, 7, 8, 12].forEach((c) => (subRow.getCell(c).numFmt = "#,##0"));
      [9, 13].forEach((c) => (subRow.getCell(c).numFmt = "$#,##0.00"));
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
        { formula: sumExpr("E") },
        { formula: sumExpr("F") },
        { formula: sumExpr("G") },
        { formula: sumExpr("H") },
        { formula: sumExpr("I") },
        "",
        "",
        { formula: sumExpr("L") },
        { formula: sumExpr("M") },
      ];
      detail.mergeCells(dr, 1, dr, 4);
      styleSubtotalRow(grand, GRAND_FILL);
      grand.height = 26;
      [5, 6, 7, 8, 12].forEach((c) => (grand.getCell(c).numFmt = "#,##0"));
      [9, 13].forEach((c) => (grand.getCell(c).numFmt = "$#,##0.00"));
    }

    autoFitColumns(detail, 12, 32);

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

      for (const t of monthTxs) {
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
        10,
        `SCANSTOCK INVENTORY — ${longName} ${year}`,
        NAVY,
        14,
        30
      );
      styleBannerRow(
        ws,
        2,
        10,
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
      ws.mergeCells(5, 1, 5, 10);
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
        { label: "MONTH-END VALUE", value: monthEndVal, fmt: "$#,##0.00", colStart: 9, colEnd: 10 },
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
      ws.mergeCells(mr, 1, mr, 10);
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
          10,
          `${cat.toUpperCase()} — ${longName} ${year} SUMMARY`,
          bannerColor,
          10,
          22
        );
        mr++;

        const h = ws.getRow(mr);
        h.values = [
          "Barcode / SKU",
          "Category",
          "Product Name",
          "Opening\nBalance",
          "Stock In\n(Month)",
          "Stock Out\n(Month)",
          "Closing\nBalance",
          "Unit Price\n(USD)",
          "Closing Value\n(USD)",
          "Status",
        ];
        styleTableHeader(h);
        mr++;

        const firstR = mr;
        catProducts.forEach((p, pIdx) => {
          const st = statsByMonthProduct.get(m)?.get(p.id) ?? {
            opening: 0,
            qtyIn: 0,
            qtyOut: 0,
            closing: 0,
            closingValue: 0,
          };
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
            status.label,
          ];
          applyZebraAndBorders(row, pIdx);
          [4, 5, 6, 7].forEach((c) => (row.getCell(c).numFmt = "#,##0"));
          [8, 9].forEach((c) => (row.getCell(c).numFmt = "$#,##0.00"));
          row.getCell(10).font = {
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
          "",
        ];
        ws.mergeCells(mr, 1, mr, 3);
        styleSubtotalRow(sr, subtotalColor);
        [4, 5, 6, 7].forEach((c) => (sr.getCell(c).numFmt = "#,##0"));
        sr.getCell(9).numFmt = "$#,##0.00";
        mSubRows.push(mr);
        mr += 2;
      });

      if (mSubRows.length > 0) {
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
          "",
        ];
        ws.mergeCells(mr, 1, mr, 3);
        styleSubtotalRow(gt, GRAND_FILL);
        [4, 5, 6, 7].forEach((c) => (gt.getCell(c).numFmt = "#,##0"));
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
            tx.product.barcode,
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
