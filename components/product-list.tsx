"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Barcode, Package, Pencil, Trash2 } from "lucide-react";
import {
  formatCurrency, formatUnitLabel, getCategoryColorClasses,
  getStockStatus, getTargetParLevel, type ProductDTO,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PieceLabels } from "@/components/piece-labels";
import { CopyCode } from "@/components/copy-code";
import { categoryCode, productCode } from "@/lib/piece-codes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ProductListProps {
  products: ProductDTO[];
  colorByCategory: ReadonlyMap<string, string>;
  categoryCodes: ReadonlyMap<string, number | undefined>;
  canEdit: boolean;
  onEdit: (product: ProductDTO) => void;
  onDelete: (product: ProductDTO) => void;
}

const columns = [
  { key: "name", label: "Product", style: "pl-5" },
  { key: "category", label: "Category", style: "w-[18%]" },
  { key: "unitPrice", label: "Unit price", style: "w-[14%] text-right" },
  { key: "quantity", label: "On hand", style: "w-[18%] text-right" },
  { key: "status", label: "Status", style: "w-40 pl-6" },
] as const;
type SortKey = typeof columns[number]["key"];

const tones = {
  success: {
    label: "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
    bar: "bg-emerald-500",
    rank: 2,
  },
  warning: {
    label: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    bar: "bg-amber-500",
    rank: 1,
  },
  destructive: {
    label: "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
    bar: "bg-rose-500",
    rank: 0,
  },
};

function sortValue(product: ProductDTO, key: SortKey) {
  if (key !== "status") return product[key];
  return tones[getStockStatus(product.quantity, product.lowStockThreshold).tone].rank;
}

export function ProductList({ products, colorByCategory, categoryCodes, canEdit, onEdit, onDelete }: ProductListProps) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return products;
    const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
    return [...products].sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      const order = typeof x === "number" && typeof y === "number"
        ? x - y : collator.compare(String(x), String(y));
      return sort.ascending ? order : -order;
    });
  }, [products, sort]);

  return (
    <Card className="gap-0 rounded-2xl py-0">
      <Table aria-label="Products" className="max-md:block md:table-fixed">
        <TableHeader className="bg-muted/55 max-md:sr-only">
          <TableRow className="hover:bg-transparent [&_th]:h-11 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted-foreground">
            {columns.map(({ key, label, style }) => {
              const active = sort?.key === key;
              const Icon = !active ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown;
              return (
                <TableHead key={key} className={style}
                  aria-sort={!active ? "none" : sort.ascending ? "ascending" : "descending"}>
                  <button
                    type="button"
                    className={cn("inline-flex h-full items-center gap-1.5 hover:text-foreground max-md:hidden", active && "text-foreground")}
                    onClick={() => setSort(!active ? { key, ascending: true }
                      : sort.ascending ? { key, ascending: false } : null)}
                  >
                    {label}
                    <Icon className={cn("size-3.5", !active && "opacity-50")} aria-hidden />
                  </button>
                  <span className="md:hidden">{label}</span>
                </TableHead>
              );
            })}
            <TableHead className={cn("pr-5 text-right", canEdit ? "w-36" : "w-20")}>
              {canEdit ? "Actions" : "Pieces"}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="max-md:block">
          {rows.map((product) => {
            const { name, barcode, category, quantity, lowStockThreshold, unitsPerBox, unitType } = product;
            const colors = getCategoryColorClasses(colorByCategory.get(category));
            const code = categoryCodes.get(category);
            const status = getStockStatus(quantity, lowStockThreshold);
            const tone = tones[status.tone];
            const target = getTargetParLevel(lowStockThreshold);
            const percent = Math.max(0, Math.min(100, quantity * 100 / target));
            const boxes = Math.floor(quantity / unitsPerBox);
            return (
              <TableRow key={product.id} className="hover:bg-muted/30 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-2.5 max-md:p-4 max-md:[&_td]:p-0 md:[&_td]:py-4">
                <TableCell className="min-w-0 md:pl-5">
                  <div className="flex items-center gap-3">
                    <span className={cn("hidden size-10 shrink-0 place-items-center rounded-xl lg:grid", colors.badge)}>
                      <Package className="size-5" strokeWidth={1.7} aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug whitespace-normal [overflow-wrap:anywhere]">{name}</p>
                      <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                        <Barcode className="size-4 shrink-0" aria-hidden />
                        <span className="truncate" title={barcode}>SKU {barcode}</span>
                      </div>
                      <div className="mt-1"><CopyCode label="Product" value={productCode(product.code)} /></div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="min-w-0 max-md:col-start-1 max-md:row-start-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    <span className={cn("size-2 shrink-0 rounded-full", colors.dot)} />
                    <span className="whitespace-normal [overflow-wrap:anywhere]">{category}</span>
                  </div>
                  {code !== undefined && <div className="mt-1"><CopyCode label="Category" value={categoryCode(code)} /></div>}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums max-md:col-start-2 max-md:row-start-2">
                  {formatCurrency(product.unitPrice)}
                  <span className="text-xs text-muted-foreground md:hidden"> each</span>
                </TableCell>
                <TableCell className="text-right max-md:col-start-2 max-md:row-start-3">
                  <div className="text-base leading-5 font-semibold tabular-nums">
                    {quantity.toLocaleString("en-US")}{" "}
                    <span className="text-xs font-normal text-muted-foreground">{formatUnitLabel(unitType, quantity)}</span>
                  </div>
                  <div className="mt-1.5 ml-auto h-1 w-24 max-w-full overflow-hidden rounded-full bg-muted"
                    title={`Target ${target} · Low stock at ${lowStockThreshold}`}>
                    <div className={cn("h-full rounded-full motion-safe:transition-[width]", tone.bar)} style={{ width: percent + "%" }} />
                  </div>
                  {unitsPerBox > 1 && (
                    <p className="mt-1 text-[11px] whitespace-normal text-muted-foreground">
                      {boxes} {boxes === 1 ? "box" : "boxes"} + {quantity % unitsPerBox} · {unitsPerBox}/box
                    </p>
                  )}
                </TableCell>
                <TableCell className="max-md:col-start-1 max-md:row-start-3 md:pl-6">
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", tone.label)}>
                    <span className={cn("size-1.5 rounded-full", tone.bar)} />
                    {status.label}
                  </span>
                </TableCell>
                <TableCell className="text-right max-md:col-start-2 max-md:row-start-1 md:pr-5">
                  <div className="inline-flex items-center gap-1 text-muted-foreground">
                    <PieceLabels product={product} canEdit={canEdit} compact />
                    {canEdit && <>
                      <Button variant="ghost" size="icon" className="rounded-lg" aria-label={`Edit ${name}`}
                        title="Edit product" onClick={() => onEdit(product)}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${name}`} title="Delete product"
                        className="rounded-lg hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => onDelete(product)}>
                        <Trash2 />
                      </Button>
                    </>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
