"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpDown, ArrowUpRight, CalendarDays, Download, History, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { groupHistory, historyTime, orderHistory, type HistoryEntry, type HistoryOrder } from "@/lib/history";
import { getCategoryColorClasses } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ExportExcelButton } from "@/components/export-excel-button";

interface HistoryTableProps {
  initialTransactions: HistoryEntry[];
  categoryColors: Record<string, string>;
  nextPage: number | null;
}

const ACTION_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "IN", label: "Stock In" },
  { value: "OUT", label: "Stock Out" },
] as const;

function TransactionNote({ transaction }: { transaction: HistoryEntry }) {
  if (!transaction.note) return null;
  return (
    <p className="mt-1 max-w-sm whitespace-normal text-xs wrap-anywhere text-muted-foreground">
      <span className="font-medium">{transaction.type === "OUT" ? "Reason" : "Note"}:</span>{" "}
      {transaction.note}
    </p>
  );
}

export function HistoryTable({ initialTransactions, categoryColors, nextPage }: HistoryTableProps) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<"ALL" | "IN" | "OUT">("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const months = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromMs = fromDate ? Date.parse(`${fromDate}T00:00:00+07:00`) : null;
    const toMs = toDate ? Date.parse(`${toDate}T23:59:59.999+07:00`) : null;

    const filtered = initialTransactions.filter((tx) => {
      if (actionFilter !== "ALL" && tx.type !== actionFilter) return false;
      const createdMs = new Date(tx.createdAt).getTime();
      if (fromMs !== null && createdMs < fromMs) return false;
      if (toMs !== null && createdMs > toMs) return false;
      if (!q) return true;
      return (
        tx.productName.toLowerCase().includes(q) ||
        tx.recordedByName?.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        tx.barcode.toLowerCase().includes(q) ||
        (/^\d{4}-\d{6}-\d{8}$/.test(q) && tx.barcode === q.replaceAll("-", "")) ||
        (tx.note?.toLowerCase().includes(q) ?? false)
      );
    });
    return groupHistory(filtered);
  }, [initialTransactions, search, actionFilter, fromDate, toDate]);

  function clearFilters() {
    setSearch("");
    setActionFilter("ALL");
    setFromDate("");
    setToDate("");
  }

  const hasFilters = Boolean(
    search || actionFilter !== "ALL" || fromDate || toDate
  );

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl border-border/80 py-0">
        <CardContent className="flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product, barcode, category, user or note..."
              className="h-11 rounded-xl pl-10"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/80 p-1 sm:w-56 lg:shrink-0">
            {ACTION_FILTERS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setActionFilter(opt.value)}
                className={cn(
                  "h-9 rounded-lg text-xs font-semibold transition-all",
                  actionFilter === opt.value
                    ? opt.value === "IN"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : opt.value === "OUT"
                        ? "bg-rose-600 text-white shadow-xs"
                        : "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:flex lg:shrink-0 lg:items-center">
            <label className="flex min-w-0 items-center gap-2 lg:block">
              <span className="w-10 shrink-0 text-xs font-medium text-muted-foreground sm:hidden">
                From
              </span>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Filter from date"
                className="h-10 w-full min-w-0 rounded-xl lg:w-38"
              />
            </label>
            <label className="flex min-w-0 items-center gap-2 lg:block">
              <span className="w-10 shrink-0 text-xs font-medium text-muted-foreground sm:hidden">
                To
              </span>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Filter to date"
                className="h-10 w-full min-w-0 rounded-xl lg:w-38"
              />
            </label>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasFilters}
                onClick={clearFilters}
                className="h-10 flex-1 shrink-0 rounded-xl px-4 disabled:opacity-45 sm:w-16 sm:flex-none sm:px-3 lg:border-transparent lg:bg-transparent lg:shadow-none lg:hover:bg-muted"
              >
                Clear
              </Button>
              <ExportExcelButton
                defaultFrom={fromDate}
                defaultTo={toDate}
                label="Export"
                className="h-10 flex-1 rounded-xl sm:flex-none"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {nextPage && (
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>Filters and sorting apply to the latest {initialTransactions.length.toLocaleString("en-US")} transactions loaded.</span>
          <Link href={`/history?page=${nextPage}`} scroll={false} prefetch={false}
            className="shrink-0 font-medium text-foreground underline underline-offset-4">
            Load older transactions
          </Link>
        </div>
      )}
      {months.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <History className="h-6 w-6" />
            </span>
            <p className="text-sm font-semibold">No matching transactions</p>
            <p className="text-xs text-muted-foreground">
              Scan items on the Scan tab or adjust your filters.
            </p>
          </CardContent>
        </Card>
      ) : (
        months.map(({ month, categories }) => (
          <section key={month} className="space-y-3 pt-2">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <CalendarDays className="size-4 text-muted-foreground" />
              {month}
              <span className="ml-1 h-px flex-1 bg-border" />
            </h2>
            {categories.map(([category, rows]) => (
              <CategoryHistory
                key={category}
                month={month}
                category={category}
                color={categoryColors[category]}
                rows={rows}
              />
            ))}
          </section>
        ))
      )}
    </div>
  );
}

function CategoryHistory({ month, category, color, rows: entries }: {
  month: string;
  category: string;
  color?: string;
  rows: HistoryEntry[];
}) {
  const [exporting, setExporting] = useState(false);
  const [order, setOrder] = useState<HistoryOrder>("newest");
  const rows = useMemo(() => orderHistory(entries, order), [entries, order]);
  const colors = getCategoryColorClasses(color);
  const timeSort = order === "newest" ? "descending" : order === "oldest" ? "ascending" : undefined;
  const actionSort = order === "IN" ? "ascending" : order === "OUT" ? "descending" : undefined;

  function sortButton(column: "Time" | "Action") {
    const isTime = column === "Time";
    const direction = isTime ? timeSort : actionSort;
    const Icon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowUpDown;
    const next = isTime
      ? order === "newest" ? "oldest" : "newest"
      : order === "IN" ? "OUT" : "IN";
    const label = `Sort ${category} in ${month} by ${column.toLowerCase()}, ${next} first`;
    return (
      <button
        type="button"
        className={cn(
          "inline-flex min-h-10 items-center gap-1.5 rounded-md font-medium hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          direction ? "text-foreground" : "text-muted-foreground"
        )}
        aria-label={label}
        title={label}
        onClick={() => setOrder(next)}
      >
        {column}
        <Icon aria-hidden className="size-3.5" />
        {direction && <span className="text-xs text-muted-foreground md:hidden">{order} first</span>}
      </button>
    );
  }

  async function exportGroup() {
    setExporting(true);
    try {
      const { buildHistoryExport } = await import("@/lib/history-export");
      const { blob, filename } = await buildHistoryExport(month, category, rows);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      toast.error("Could not export this group. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card className="gap-0 rounded-2xl border-border/80 py-0">
      <div className={cn(
        "flex items-center justify-between gap-3 border-b border-current/10 px-4 py-2.5 md:px-5",
        colors.badge
      )}>
        <span aria-hidden className={cn("w-1 shrink-0 self-stretch rounded-full", colors.bar)} />
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{category}</h3>
          <span className="shrink-0 text-xs font-medium tabular-nums">
            {rows.length} {rows.length === 1 ? "transaction" : "transactions"}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg border-current/15 bg-card/80 text-inherit hover:bg-card"
          aria-label={`Export ${category} transactions for ${month} to Excel`}
          disabled={exporting}
          onClick={exportGroup}
        >
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          Export
        </Button>
      </div>
      {/* Mobile-friendly card list */}
      <div className="flex items-center justify-between gap-2 border-b px-4 text-xs md:hidden">
        {sortButton("Time")}
        {sortButton("Action")}
      </div>
      <div className="divide-y divide-border/70 md:hidden">
        {rows.map((tx) => (
          <div
            key={tx.id}
            className="flex items-center justify-between gap-3 px-4 py-3.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                  tx.type === "IN"
                    ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                    : "bg-rose-500/12 text-rose-700 dark:text-rose-400"
                )}
              >
                {tx.type === "IN" ? (
                  <ArrowDownLeft className="h-4 w-4 stroke-[2.2]" />
                ) : (
                  <ArrowUpRight className="h-4 w-4 stroke-[2.2]" />
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight">
                  {tx.productName}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  <span className="font-mono">{tx.barcode}</span> ·{" "}
                  {historyTime.format(new Date(tx.createdAt))}
                </p>
                <TransactionNote transaction={tx} />
                <p className="mt-1 break-words text-xs text-muted-foreground">
                  {tx.recordedByName ? <>Recorded by <span className="font-medium text-foreground">{tx.recordedByName}</span></> : "User not recorded"}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p
                className={cn(
                  "text-sm font-bold tabular-nums",
                  tx.type === "IN"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {tx.quantityChanged > 0
                  ? `+${tx.quantityChanged}`
                  : tx.quantityChanged}
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Bal: {tx.resultingStock}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop / tablet table */}
      <Table className="hidden md:table" aria-label={category}>
        <TableHeader className="text-muted-foreground">
          <TableRow>
            <TableHead className="whitespace-nowrap pl-5" aria-sort={timeSort}>{sortButton("Time")}</TableHead>
            <TableHead>Product</TableHead>
            <TableHead>Recorded by</TableHead>
            <TableHead className="whitespace-nowrap" aria-sort={actionSort}>{sortButton("Action")}</TableHead>
            <TableHead className="text-right whitespace-nowrap">
              Change
            </TableHead>
            <TableHead className="pr-5 text-right whitespace-nowrap">
              New Stock
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((tx) => (
            <TableRow key={tx.id} className="hover:bg-muted/40">
              <TableCell className="whitespace-nowrap pl-5 text-xs text-muted-foreground">
                {historyTime.format(new Date(tx.createdAt))}
              </TableCell>
              <TableCell>
                <div>
                  <p className="text-sm font-semibold leading-tight">
                    {tx.productName}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {tx.barcode}
                  </p>
                  <TransactionNote transaction={tx} />
                </div>
              </TableCell>
              <TableCell className="max-w-48 break-words whitespace-normal text-sm">
                {tx.recordedByName ?? <span className="text-xs text-muted-foreground">Not recorded</span>}
              </TableCell>
              <TableCell>
                <Badge
                  variant="secondary"
                  className={cn(
                    "gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold",
                    tx.type === "IN"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                      : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
                  )}
                >
                  {tx.type === "IN" ? (
                    <ArrowDownLeft className="h-3 w-3" />
                  ) : (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                  {tx.type}
                </Badge>
              </TableCell>
              <TableCell
                className={cn(
                  "text-right font-bold tabular-nums",
                  tx.type === "IN"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {tx.quantityChanged > 0
                  ? `+${tx.quantityChanged}`
                  : tx.quantityChanged}
              </TableCell>
              <TableCell className="pr-5 text-right font-semibold tabular-nums">
                {tx.resultingStock}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
