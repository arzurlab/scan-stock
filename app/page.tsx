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

async function DashboardContent() {
  await connection();
  await requirePageSession();
  const data = await getDashboardData();

  return (
    <div className="space-y-5">
      {/* Hero Summary Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-850 to-slate-800 p-5 text-white shadow-xl shadow-slate-900/15 sm:p-7 lg:p-8 dark:from-slate-900 dark:via-slate-800 dark:to-emerald-950/60 dark:ring-1 dark:ring-white/10">
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-10 h-44 w-44 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 backdrop-blur-sm">
              <Boxes className="h-3.5 w-3.5" />
              Total Units in Stock
            </div>
            <p className="text-4xl font-bold tracking-tight tabular-nums sm:text-5xl lg:text-6xl">
              {data.totalItemsInStock.toLocaleString()}
            </p>
            <p className="flex items-center gap-1.5 text-xs text-slate-300 sm:text-sm">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              Est. value:{" "}
              <span className="font-semibold text-white tabular-nums">
                {formatCurrency(data.totalInventoryValue)}
              </span>
            </p>
          </div>

          <div className="flex gap-2.5">
            <Link
              href="/scan"
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition-all hover:bg-emerald-400 active:scale-[0.98] sm:flex-none"
            >
              <ScanBarcode className="h-4 w-4" />
              Scan Stock
            </Link>
            <ExportExcelButton
              variant="secondary"
              label="Export"
              className="h-11 flex-1 rounded-xl border border-white/15 bg-white/10 px-5 text-sm font-medium text-white backdrop-blur-sm hover:bg-white/20 sm:flex-none"
            />
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Link href="/products" className="group block">
          <Card className="h-full rounded-2xl border-border/80 transition-all hover:border-border hover:shadow-md">
            <CardContent className="flex items-center justify-between p-4 sm:p-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Total Products
                </p>
                <p className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                  {data.totalProducts.toLocaleString()}
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600 transition-transform group-hover:scale-105 dark:bg-sky-500/15 dark:text-sky-400">
                <Package className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </Link>

        <Link href="/products" className="group block">
          <Card
            className={cn(
              "h-full rounded-2xl border-border/80 transition-all hover:shadow-md",
              data.lowStockCount > 0 &&
                "border-amber-500/40 bg-amber-500/[0.04] hover:border-amber-500/60"
            )}
          >
            <CardContent className="flex items-center justify-between p-4 sm:p-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Low Stock Alerts
                </p>
                <p
                  className={cn(
                    "text-2xl font-bold tracking-tight tabular-nums sm:text-3xl",
                    data.lowStockCount > 0 &&
                      "text-amber-700 dark:text-amber-400"
                  )}
                >
                  {data.lowStockCount.toLocaleString()}
                </p>
              </div>
              <span
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-2xl transition-transform group-hover:scale-105",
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

        <Card className="hidden h-full rounded-2xl border-border/80 lg:block">
          <CardContent className="flex items-center justify-between p-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Total Units
              </p>
              <p className="text-3xl font-bold tracking-tight tabular-nums">
                {data.totalItemsInStock.toLocaleString()}
              </p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Boxes className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="hidden h-full rounded-2xl border-border/80 lg:block">
          <CardContent className="flex items-center justify-between p-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Inventory Value
              </p>
              <p className="text-2xl font-bold tracking-tight tabular-nums xl:text-3xl">
                {formatCurrency(data.totalInventoryValue)}
              </p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
              <TrendingUp className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Stock by Category */}
      {data.categoryBreakdown.length > 0 && (
        <Card className="overflow-hidden rounded-2xl border-border/80">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border/70 px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Tag className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-sm font-semibold">
                  Stock by Category
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.categoryBreakdown.length}{" "}
                  {data.categoryBreakdown.length === 1 ? "category" : "categories"}{" "}
                  with products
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
          <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
            {data.categoryBreakdown.map((cat) => {
              const classes = getCategoryColorClasses(cat.color);
              const pct =
                data.totalItemsInStock > 0
                  ? Math.round((cat.totalUnits / data.totalItemsInStock) * 100)
                  : 0;
              return (
                <div
                  key={cat.id}
                  className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn("h-2.5 w-2.5 shrink-0 rounded-full", classes.dot)}
                      />
                      <span className="truncate text-sm font-semibold">
                        {cat.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-bold tabular-nums">
                      {cat.totalUnits} units
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", classes.bar)}
                      style={{ width: `${Math.max(pct, cat.totalUnits > 0 ? 5 : 0)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {cat.productCount}{" "}
                    {cat.productCount === 1 ? "product" : "products"} · {pct}% of stock
                  </p>
                </div>
              );
            })}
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
        <Card className="overflow-hidden rounded-2xl border-amber-500/35">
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
      <Card className="overflow-hidden rounded-2xl border-border/80">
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
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Real-time inventory health &amp; stock activity
        </p>
      </div>

      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent />
      </Suspense>
    </div>
  );
}
