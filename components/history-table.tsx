"use client";

import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, History, Search } from "lucide-react";
import { formatDateTime, type TransactionDTO } from "@/lib/types";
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
  initialTransactions: TransactionDTO[];
}

const ACTION_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "IN", label: "Stock In" },
  { value: "OUT", label: "Stock Out" },
] as const;

export function HistoryTable({ initialTransactions }: HistoryTableProps) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<"ALL" | "IN" | "OUT">("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    return initialTransactions.filter((tx) => {
      if (actionFilter !== "ALL" && tx.type !== actionFilter) return false;
      const createdMs = new Date(tx.createdAt).getTime();
      if (fromMs !== null && createdMs < fromMs) return false;
      if (toMs !== null && createdMs > toMs) return false;
      if (!q) return true;
      return (
        tx.productName.toLowerCase().includes(q) ||
        tx.barcode.toLowerCase().includes(q) ||
        (tx.note?.toLowerCase().includes(q) ?? false)
      );
    });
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
      <Card className="rounded-2xl border-border/80">
        <CardContent className="flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product or barcode..."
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

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto] lg:flex lg:shrink-0 lg:items-center">
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Filter from date"
              className="h-10 rounded-xl lg:w-38"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Filter to date"
              className="h-10 rounded-xl lg:w-38"
            />
            <div className="col-span-2 flex gap-2 sm:col-span-1">
              {hasFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="h-10 rounded-xl"
                >
                  Clear
                </Button>
              )}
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

      {filtered.length === 0 ? (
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
        <>
          {/* Mobile-friendly card list */}
          <Card className="overflow-hidden rounded-2xl border-border/80 md:hidden">
            <div className="divide-y divide-border/70">
              {filtered.map((tx) => (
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
                        {formatDateTime(tx.createdAt)}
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
          </Card>

          {/* Desktop / tablet table */}
          <Card className="hidden overflow-hidden rounded-2xl border-border/80 md:block">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="whitespace-nowrap pl-5">Time</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="whitespace-nowrap">Action</TableHead>
                  <TableHead className="text-right whitespace-nowrap">
                    Change
                  </TableHead>
                  <TableHead className="pr-5 text-right whitespace-nowrap">
                    New Stock
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((tx) => (
                  <TableRow key={tx.id} className="hover:bg-muted/40">
                    <TableCell className="whitespace-nowrap pl-5 text-xs text-muted-foreground">
                      {formatDateTime(tx.createdAt)}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-sm font-semibold leading-tight">
                          {tx.productName}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {tx.barcode}
                        </p>
                      </div>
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
        </>
      )}
    </div>
  );
}
