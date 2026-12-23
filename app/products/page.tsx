import { Suspense } from "react";
import { connection } from "next/server";
import { getCategories, getProducts } from "@/actions/inventory";
import { requirePageSession } from "@/lib/auth-session";
import { canEditStock } from "@/lib/roles";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductsManager } from "@/components/products-manager";

async function ProductsList() {
  await connection();
  const { role } = await requirePageSession();
  const [products, categories] = await Promise.all([
    getProducts(),
    getCategories(),
  ]);
  return (
    <ProductsManager
      initialProducts={products}
      initialCategories={categories}
      canEdit={canEditStock(role)}
      canAddStock={role === "OWNER"}
    />
  );
}

export default function ProductsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Products
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage your catalog, packaging, pricing, and low stock thresholds
        </p>
      </div>
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-11 rounded-xl" />
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-36 rounded-2xl" />
              <Skeleton className="h-36 rounded-2xl" />
              <Skeleton className="h-36 rounded-2xl" />
            </div>
          </div>
        }
      >
        <ProductsList />
      </Suspense>
    </div>
  );
}
