import { Suspense } from "react";
import { connection } from "next/server";
import { getTransactionHistory } from "@/actions/inventory";
import { requirePageSession } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { Skeleton } from "@/components/ui/skeleton";
import { HistoryTable } from "@/components/history-table";
import { LiveRefresh } from "@/components/live-refresh";

type HistoryProps = { searchParams: Promise<{ page?: string }> };

async function HistoryContent({ searchParams }: HistoryProps) {
  await connection();
  await requirePageSession();
  const requested = Number((await searchParams).page);
  const page = Number.isInteger(requested) && requested > 0 && requested < 1000000 ? requested : 1;
  const limit = page * 300;
  const [transactions, categories] = await Promise.all([
    getTransactionHistory({ limit: limit + 1 }),
    prisma.category.findMany({ select: { name: true, color: true } }),
  ]);
  return (
    <>
      <LiveRefresh />
      <HistoryTable
        initialTransactions={transactions.slice(0, limit)}
        categoryColors={Object.fromEntries(categories.map(c => [c.name, c.color]))}
        nextPage={transactions.length > limit ? page + 1 : null}
      />
    </>
  );
}

export default function HistoryPage({ searchParams }: HistoryProps) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Transaction History
        </h1>
        <p className="text-sm text-muted-foreground">
          Stock movements by month and category · Phnom Penh time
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
        <HistoryContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
