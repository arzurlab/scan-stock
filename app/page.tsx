import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Package,
  ScanBarcode,
  Tag,
  TrendingUp,
} from "lucide-react";
import { getDashboardData } from "@/actions/inventory";
import { requirePageSession } from "@/lib/auth-session";
import {
  formatCurrency,
  formatDateTime,
  getCategoryColorClasses,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportExcelButton } from "@/components/export-excel-button";
import { LiveRefresh } from "@/components/live-refresh";

async function DashboardContent() {
  await connection();
  await requirePageSession();
  const data = await getDashboardData();

  return (
    <div className="space-y-5">
      <LiveRefresh />
      {/* Header & Summary Card */}
      <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
              <Boxes className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              Warehouse Overview
            </div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              Dashboard
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:text-sm">
              <span>Real-time inventory health &amp; stock activity</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Stock value:{" "}
                <strong className="font-mono font-semibold text-foreground tabular-nums">
                  {formatCurrency(data.totalInventoryValue)}
                </strong>
              </span>
              {data.estimatedReorderBudget > 0 && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                    Reorder budget:{" "}
                    <strong className="font-mono font-semibold tabular-nums">
                      {formatCurrency(data.estimatedReorderBudget)}
                    </strong>
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex gap-2.5">
            <Link
              href="/scan"
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-emerald-500 active:scale-[0.98] sm:flex-none"
            >
              <ScanBarcode className="h-4 w-4" />
              Scan Stock
            </Link>
            <ExportExcelButton
              variant="outline"
              label="Export"
              className="h-10 flex-1 rounded-lg px-4 text-sm font-medium sm:flex-none"
            />
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Link href="/products" className="group block">
          <Card className="h-full gap-0 rounded-2xl border-border/80 py-0 transition-all hover:border-border hover:shadow-sm">
            <CardContent className="flex-row items-center justify-between p-4 sm:p-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Active SKUs
                </p>
                <p className="font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                  {data.totalProducts.toLocaleString()}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {data.categoryBreakdown.length}{" "}
                  {data.categoryBreakdown.length === 1 ? "category" : "categories"}
                </p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 transition-transform group-hover:scale-105 dark:bg-sky-500/15 dark:text-sky-400">
                <Package className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </Link>

        <Card className="h-full gap-0 rounded-2xl border-border/80 py-0">
          <CardContent className="flex-row items-center justify-between p-4 sm:p-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Current Stock (Qty)
              </p>
              <p className="font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                {data.totalItemsInStock.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {data.totalIndividualUnits.toLocaleString()} individual units
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Boxes className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="h-full gap-0 rounded-2xl border-border/80 py-0">
          <CardContent className="flex-row items-center justify-between p-4 sm:p-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Current Stock Value
              </p>
              <p className="font-mono text-xl font-bold tracking-tight tabular-nums sm:text-2xl xl:text-3xl">
                {formatCurrency(data.totalInventoryValue)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Total valuation (USD)
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
              <TrendingUp className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>

        <Link href="/products" className="group block">
          <Card
            className={cn(
              "h-full gap-0 rounded-2xl border-border/80 py-0 transition-all hover:shadow-sm",
              data.lowStockCount > 0 &&
                "border-amber-500/40 bg-amber-500/[0.04] hover:border-amber-500/60"
            )}
          >
            <CardContent className="flex-row items-center justify-between p-4 sm:p-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Items to Reorder
                </p>
                <p
                  className={cn(
                    "font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl",
                    data.lowStockCount > 0 &&
                      "text-amber-700 dark:text-amber-400"
                  )}
                >
                  {data.lowStockCount.toLocaleString()}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Est. budget: {formatCurrency(data.estimatedReorderBudget)}
                </p>
              </div>
              <span
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105",
                  data.lowStockCount > 0
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                )}
              >
                <AlertTriangle className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Category Summary & Replenishment */}
      {data.categoryBreakdown.length > 0 && (
        <Card className="gap-0 overflow-hidden rounded-2xl border-border/80 py-0">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border/70 px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Tag className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-sm font-semibold">
                  Inventory Summary &amp; Replenishment by Category
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.categoryBreakdown.length}{" "}
                  {data.categoryBreakdown.length === 1 ? "category" : "categories"}{" "}
                  · Quantities, individual units, valuation &amp; reorder budget
                </CardDescription>
              </div>
            </div>
            <Link
              href="/products"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              Browse
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-2.5 sm:px-5">Category</th>
                    <th className="px-3 py-2.5 text-right">SKUs</th>
                    <th className="px-3 py-2.5 text-right">Stock Qty</th>
                    <th className="hidden px-3 py-2.5 text-right sm:table-cell">
                      Indiv. Units
                    </th>
                    <th className="px-3 py-2.5 text-right">Stock Value</th>
                    <th className="hidden px-3 py-2.5 text-right md:table-cell">
                      Reorder
                    </th>
                    <th className="px-4 py-2.5 text-right sm:px-5">
                      Est. Reorder Cost
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.categoryBreakdown.map((cat) => {
                    const classes = getCategoryColorClasses(cat.color);
                    const catIndiv = cat.totalIndividualUnits ?? cat.totalUnits;
                    const catValue = cat.totalValue ?? 0;
                    const catLow = cat.lowStockCount ?? 0;
                    const catReorder = cat.reorderCost ?? 0;
                    return (
                      <tr
                        key={cat.id}
                        className="transition-colors hover:bg-muted/30"
                      >
                        <td className="px-4 py-3 sm:px-5">
                          <span className="flex items-center gap-2">
                            <span
                              className={cn(
                                "h-2.5 w-2.5 shrink-0 rounded-full",
                                classes.dot
                              )}
                            />
                            <span className="font-semibold">{cat.name}</span>
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                          {cat.productCount.toLocaleString()}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                          {cat.totalUnits.toLocaleString()}
                        </td>
                        <td className="hidden px-3 py-3 text-right font-mono text-xs text-muted-foreground tabular-nums sm:table-cell">
                          {catIndiv.toLocaleString()}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                          {formatCurrency(catValue)}
                        </td>
                        <td className="hidden px-3 py-3 text-right font-mono text-xs tabular-nums md:table-cell">
                          {catLow > 0 ? (
                            <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-400">
                              {catLow}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums sm:px-5">
                          <span
                            className={cn(
                              catReorder > 0
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-muted-foreground"
                            )}
                          >
                            {formatCurrency(catReorder)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border bg-muted/50 font-semibold">
                    <td className="px-4 py-3 text-xs uppercase tracking-wider sm:px-5">
                      Total
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {data.totalProducts.toLocaleString()}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {data.totalItemsInStock.toLocaleString()}
                    </td>
                    <td className="hidden px-3 py-3 text-right font-mono text-xs tabular-nums sm:table-cell">
                      {data.totalIndividualUnits.toLocaleString()}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatCurrency(data.totalInventoryValue)}
                    </td>
                    <td className="hidden px-3 py-3 text-right font-mono text-xs tabular-nums md:table-cell">
                      {data.lowStockCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums sm:px-5">
                      {formatCurrency(data.estimatedReorderBudget)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Content Grid: side-by-side on desktop */}
      <div
        className={cn(
          "grid grid-cols-1 gap-5",
          data.lowStockProducts.length > 0 && "lg:grid-cols-2 lg:items-start"
        )}
      >

      {/* Low Stock Alerts */}
      {data.lowStockProducts.length > 0 && (
        <Card className="gap-0 overflow-hidden rounded-2xl border-amber-500/35 py-0">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-amber-500/15 bg-amber-500/[0.04] px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-sm font-semibold">
                  Low Stock Alerts
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.lowStockCount}{" "}
                  {data.lowStockCount === 1 ? "item needs" : "items need"}{" "}
                  restocking
                </CardDescription>
              </div>
            </div>
            <Link
              href="/products"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-500/10 dark:text-amber-400"
            >
              Manage
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-border/70 p-0">
            {data.lowStockProducts.slice(0, 6).map((item) => {
              const denom = Math.max(item.lowStockThreshold, 1);
              const pct = Math.min(100, Math.round((item.quantity / denom) * 100));
              const isOut = item.quantity === 0;

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">
                        {item.name}
                      </p>
                      <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                        {item.barcode}
                      </span>
                    </div>
                    <div className="h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          isOut ? "bg-rose-500" : "bg-amber-500"
                        )}
                        style={{ width: `${Math.max(pct, isOut ? 0 : 8)}%` }}
                      />
                    </div>
                  </div>
                  <Badge
                    variant={isOut ? "destructive" : "secondary"}
                    className={cn(
                      "shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums",
                      !isOut &&
                        "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                    )}
                  >
                    {item.quantity} / {item.lowStockThreshold}
                  </Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Recent Activity */}
      <Card className="gap-0 overflow-hidden rounded-2xl border-border/80 py-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border/70 px-4 py-3.5 sm:px-5">
          <div>
            <CardTitle className="text-sm font-semibold">
              Recent Activity
            </CardTitle>
            <CardDescription className="text-xs">
              Latest stock movements across your warehouse
            </CardDescription>
          </div>
          <Link
            href="/history"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            View All
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {data.recentTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <ScanBarcode className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold">No activity yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Tap Scan Stock above to scan your first barcode and start
                tracking inventory.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {data.recentTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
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
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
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
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-44 rounded-3xl" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="hidden h-24 rounded-2xl lg:block" />
        <Skeleton className="hidden h-24 rounded-2xl lg:block" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
