"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Barcode,
  LayoutGrid,
  List,
  PackageOpen,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { deleteProduct } from "@/actions/inventory";
import { useInventorySync } from "@/hooks/use-inventory-sync";
import {
  formatCurrency,
  formatStockBreakdown,
  formatUnitLabel,
  getCategoryColorClasses,
  getStockStatus,
  type CategoryDTO,
  type ProductDTO,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProductList } from "@/components/product-list";
import { PieceLabels } from "@/components/piece-labels";
import { categoryCode, piecePrefix, productCode } from "@/lib/piece-codes";
import { CopyCode } from "@/components/copy-code";
import { ProductFormDialog } from "@/components/product-form-dialog";
import { CategoryManagerDialog } from "@/components/category-manager-dialog";

interface ProductsManagerProps {
  initialProducts: ProductDTO[];
  initialCategories: CategoryDTO[];
  canEdit?: boolean;
  canAddStock?: boolean;
}

export function ProductsManager({
  initialProducts,
  initialCategories,
  canEdit = true,
  canAddStock = false,
}: ProductsManagerProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [prevInitialProducts, setPrevInitialProducts] = useState(initialProducts);
  const [products, setProducts] = useState<ProductDTO[]>(initialProducts);
  const managedCategories = initialCategories;

  if (prevInitialProducts !== initialProducts) {
    setPrevInitialProducts(initialProducts);
    setProducts(initialProducts);
  }

  useInventorySync(() => {
    startTransition(() => {
      router.refresh();
    });
  });
  const [search, setSearch] = useState("");
  const params = useSearchParams();
  const categoryId = params.get("category");
  // The dashboard uses the category name as the ID for legacy products without a category record.
  const category = managedCategories.find(c => c.id === categoryId)?.name ??
    products.find(p => p.category === categoryId)?.category ?? null;
  const viewMode = params.get("view") === "list" ? "list" : "grid";

  function setFilter(key: "category" | "view", value: string | null) {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    window.history.replaceState(null, "", url.href);
  }

  const [formOpen, setFormOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDTO | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<ProductDTO | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const colorByCategory = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of managedCategories) {
      map.set(c.name, c.color);
    }
    return map;
  }, [managedCategories]);

  const categoryCodes = useMemo(() => new Map(
    managedCategories.map(c => [c.name, c.code])
  ), [managedCategories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/[ -]/g, "");
    const prefix = /^\d{18}$/.test(digits) ? digits.slice(0, 10) : "";
    const serial = Number(digits.slice(10));
    return products.filter((p) => {
      if (category !== null && p.category !== category) return false;
      if (!q) return true;
      const code = categoryCodes.get(p.category);
      if (prefix && serial > 0 && serial <= p.lastSerial) {
        if (code && piecePrefix(code, p.code) === prefix) return true;
      }
      return (
        productCode(p.code) === q ||
        (code !== undefined && categoryCode(code) === q) ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, category, categoryCodes]);

  function openCreateDialog() {
    setEditingProduct(null);
    setFormOpen(true);
  }

  function openEditDialog(product: ProductDTO) {
    setEditingProduct(product);
    setFormOpen(true);
  }

  function handleSaved(saved: ProductDTO) {
    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.id === saved.id);
      if (idx === -1) {
        return [saved, ...prev];
      }
      const next = [...prev];
      next[idx] = saved;
      return next;
    });
  }

  async function confirmDelete() {
    if (!deletingProduct) return;
    setIsDeleting(true);
    try {
      const result = await deleteProduct(deletingProduct.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      toast.success(`Deleted "${deletingProduct.name}"`);
      setDeletingProduct(null);
    } catch {
      toast.error("Failed to delete product.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Search + Add bar */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, code, barcode or category"
            className="h-11 rounded-xl bg-card pl-10"
          />
        </div>
        <div className="inline-flex h-11 shrink-0 items-center rounded-xl border border-border/80 bg-card p-1">
          <button
            type="button"
            onClick={() => setFilter("view", null)}
            aria-pressed={viewMode === "grid"}
            aria-label="Grid view"
            title="Grid view"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors",
              viewMode === "grid"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <LayoutGrid className="h-4 w-4" />
            <span className="hidden md:inline">Grid</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter("view", "list")}
            aria-pressed={viewMode === "list"}
            aria-label="List view"
            title="List view"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors",
              viewMode === "list"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <List className="h-4 w-4" />
            <span className="hidden md:inline">List</span>
          </button>
        </div>
        {canEdit && (
          <>
            <Button
              type="button"
              variant="outline"
              aria-label="Manage categories"
              onClick={() => setCategoryManagerOpen(true)}
              className="h-11 shrink-0 rounded-xl bg-card px-3.5 font-semibold"
            >
              <Tag className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Categories</span>
            </Button>
            <Button
              onClick={openCreateDialog}
              className="h-11 shrink-0 rounded-xl px-4 font-semibold"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add
            </Button>
          </>
        )}
      </div>

      {/* Category Filter Pills */}
      {(managedCategories.length > 0 || category !== null) && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setFilter("category", null)}
            aria-pressed={category === null}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all",
              category === null
                ? "bg-primary text-primary-foreground shadow-xs"
                : "border border-border/80 bg-card text-muted-foreground hover:text-foreground"
            )}
          >
            All ({products.length})
          </button>
          {managedCategories.map(({ id, name: cat }) => {
            const dotClass = getCategoryColorClasses(colorByCategory.get(cat)).dot;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilter("category", id)}
                aria-pressed={category === cat}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all",
                  category === cat
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "border border-border/80 bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    category === cat ? "bg-current" : dotClass
                  )}
                />
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-2.5 py-14 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <PackageOpen className="h-7 w-7" />
            </span>
            <p className="text-sm font-semibold">No products found</p>
            <p className="max-w-xs text-xs text-muted-foreground">
              {products.length === 0
                ? "Add your first product to generate piece labels."
                : "Try adjusting your search or category filter."}
            </p>
            {products.length === 0 && (
              <Button
                onClick={openCreateDialog}
                className="mt-2 h-11 rounded-xl px-5"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add First Product
              </Button>
            )}
          </CardContent>
        </Card>
      ) : viewMode === "list" ? (
        <ProductList
          products={filteredProducts}
          colorByCategory={colorByCategory}
          categoryCodes={categoryCodes}
          canEdit={canEdit}
          onEdit={openEditDialog}
          onDelete={setDeletingProduct}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product) => {
            const code = categoryCodes.get(product.category);
            const status = getStockStatus(
              product.quantity,
              product.lowStockThreshold
            );
            const target = Math.max(product.lowStockThreshold * 2, 10);
            const pct = Math.min(100, Math.round((product.quantity / target) * 100));

            return (
              <Card
                key={product.id}
                className="gap-0 rounded-2xl border-border/80 py-0 transition-all hover:border-border hover:shadow-md"
              >
                <CardContent className="flex-1 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-[15px] font-bold leading-tight">
                            {product.name}
                          </h3>
                          <Badge
                            variant={
                              status.tone === "destructive"
                                ? "destructive"
                                : "secondary"
                            }
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                              status.tone === "warning" &&
                                "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
                              status.tone === "success" &&
                                "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                            )}
                          >
                            {status.label}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-foreground/80">
                            <Barcode className="h-3 w-3" />
                            SKU {product.barcode}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                              getCategoryColorClasses(
                                colorByCategory.get(product.category)
                              ).badge
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                getCategoryColorClasses(
                                  colorByCategory.get(product.category)
                                ).dot
                              )}
                            />
                            {product.category}
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-foreground/85 tabular-nums">
                            {formatCurrency(product.unitPrice)}
                          </span>
                          {product.unitsPerBox > 1 && (
                            <>
                              <span>·</span>
                              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground/80">
                                {product.unitsPerBox}/{product.unitType} per box
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {code !== undefined && <CopyCode label="Category" value={categoryCode(code)} />}
                        <CopyCode label="Product" value={productCode(product.code)} />
                      </div>

                      {/* Stock health bar */}
                      <div className="space-y-1 pt-0.5">
                        <div className="h-1.5 w-full max-w-[240px] overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              status.tone === "destructive"
                                ? "bg-rose-500"
                                : status.tone === "warning"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                            )}
                            style={{
                              width: `${Math.max(pct, product.quantity > 0 ? 6 : 0)}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {product.unitsPerBox > 1
                            ? `${formatStockBreakdown(product.quantity, product.unitType, product.unitsPerBox)} · Alert ≤ ${product.lowStockThreshold}`
                            : `Alert threshold: ≤ ${product.lowStockThreshold} ${formatUnitLabel(product.unitType, product.lowStockThreshold)}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end justify-between gap-3">
                      <div className="text-right">
                        <p className="text-3xl font-bold leading-none tracking-tight tabular-nums">
                          {product.quantity}
                        </p>
                        <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {formatUnitLabel(product.unitType, product.quantity)}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
                <div className="flex items-center justify-between gap-2 border-t bg-muted/25 px-4 py-2">
                  <PieceLabels product={product} canEdit={canEdit} />
                  {canEdit && (
                        <div className="flex gap-1.5">
                          <Button
                            variant="outline"
                            size="icon"
                            aria-label={`Edit ${product.name}`}
                            onClick={() => openEditDialog(product)}
                            className="h-9 w-9 rounded-xl"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            aria-label={`Delete ${product.name}`}
                            onClick={() => setDeletingProduct(product)}
                            className="h-9 w-9 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ProductFormDialog
        canAddStock={canAddStock}
        open={formOpen}
        onOpenChange={setFormOpen}
        initialProduct={editingProduct}
        categories={managedCategories}
        onSuccess={handleSaved}
      />

      <CategoryManagerDialog
        open={categoryManagerOpen}
        onOpenChange={setCategoryManagerOpen}
        categories={managedCategories}
      />

      <AlertDialog
        open={Boolean(deletingProduct)}
        onOpenChange={(open) => {
          if (!open) setDeletingProduct(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete product?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove{" "}
              <span className="font-semibold text-foreground">
                {deletingProduct?.name}
              </span>{" "}
              and its transaction history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
