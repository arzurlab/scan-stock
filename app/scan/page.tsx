import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Eye, ShieldAlert } from "lucide-react";
import { requirePageSession } from "@/lib/auth-session";
import { canEditStock } from "@/lib/roles";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BarcodeScanner } from "@/components/barcode-scanner";

async function ProtectedScanner() {
  await connection();
  const { role } = await requirePageSession();

  if (!canEditStock(role)) {
    return (
      <Card className="rounded-3xl border-border/80">
        <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Eye className="h-6 w-6" />
          </span>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">View-Only Access</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Your account currently has the <strong>Viewer</strong> role. Ask a
              workspace Owner to promote you to <strong>Editor</strong> or{" "}
              <strong>Owner</strong> to scan Stock In/Out.
            </p>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/products"
              className={buttonVariants({
                variant: "outline",
                className: "rounded-xl",
              })}
            >
              Browse Products
            </Link>
            <Link
              href="/"
              className={buttonVariants({
                className: "rounded-xl",
              })}
            >
              <ShieldAlert className="mr-1.5 h-4 w-4" />
              Back to Dashboard
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return <BarcodeScanner />;
}

export default function ScanPage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <h1 className="font-heading text-xl font-bold tracking-tight sm:text-2xl">
          Barcode Scanner
        </h1>
        <p className="hidden text-sm text-muted-foreground sm:block">
          Scan a piece or box barcode, or receive a new unit by SKU. Confirm the product before updating stock.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)] lg:gap-6">
            <Skeleton className="h-[420px] rounded-3xl" />
            <div className="space-y-4">
              <Skeleton className="h-56 rounded-3xl" />
              <Skeleton className="h-28 rounded-2xl" />
            </div>
          </div>
        }
      >
        <ProtectedScanner />
      </Suspense>
    </div>
  );
}
