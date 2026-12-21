import { Suspense } from "react";
import { connection } from "next/server";
import { getTransactionHistory } from "@/actions/inventory";
import { requirePageSession } from "@/lib/auth-session";
import { Skeleton } from "@/components/ui/skeleton";
import { HistoryTable } from "@/components/history-table";

async function HistoryContent() {
  await connection();
  await requirePageSession();
  const transactions = await getTransactionHistory({ limit: 300 });
  return <HistoryTable initialTransactions={transactions} />;
}

export default function HistoryPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Transaction History
        </h1>
        <p className="text-sm text-muted-foreground">
          Filter past stock-in and stock-out scans or export to Excel
        </p>
      </div>
      <Suspense
        fallback={
          <div className="space-y-3">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        }
      >
        <HistoryContent />
      </Suspense>
    </div>
  );
}
