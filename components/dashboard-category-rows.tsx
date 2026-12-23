"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { formatCurrency, getCategoryColorClasses, type DashboardCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

export function DashboardCategoryRows({ category }: { category: DashboardCategory }) {
  const [expanded, setExpanded] = useState(false);
  const colors = getCategoryColorClasses(category.color);
  const low = category.lowStockCount ?? 0;
  const cost = category.reorderCost ?? 0;
  const warning = "font-semibold text-amber-700 dark:text-amber-400";

  return (
    <tbody className="divide-y divide-border/60 border-b border-border/60">
      <tr className={cn("relative hover:bg-muted/50 focus-within:bg-muted/50", expanded && "bg-muted/40")}>
        <th scope="row" className="px-4 py-3 text-left sm:px-5">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(open => !open)}
            className="flex cursor-pointer items-center gap-2 rounded-sm text-left font-semibold after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className={cn("size-2.5 shrink-0 rounded-full", colors.dot)} />
            {category.name}
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")} />
          </button>
        </th>
        <td className="px-3 py-3 text-right font-mono text-xs">{category.productCount.toLocaleString()}</td>
        <td className="px-3 py-3 text-right font-mono font-semibold">{category.totalUnits.toLocaleString()}</td>
        <td className="hidden px-3 py-3 text-right font-mono text-xs text-muted-foreground sm:table-cell">
          {(category.totalIndividualUnits ?? category.totalUnits).toLocaleString()}
        </td>
        <td className="px-3 py-3 text-right font-mono font-semibold">{formatCurrency(category.totalValue ?? 0)}</td>
        <td className="hidden px-3 py-3 text-right font-mono text-xs md:table-cell">
          <span className={low ? cn("rounded-md bg-amber-500/15 px-1.5 py-0.5", warning) : "text-muted-foreground"}>{low}</span>
        </td>
        <td className={cn("px-4 py-3 text-right font-mono text-xs sm:px-5", cost ? warning : "text-muted-foreground")}>
          {formatCurrency(cost)}
        </td>
      </tr>
      {expanded && category.products.map(product => (
        <tr key={product.id} className="bg-muted/15 text-right font-mono text-xs hover:bg-muted/30">
          <th scope="row" colSpan={2} className="py-2.5 pr-3 pl-8 text-left font-sans font-medium sm:pl-10">
            <div className="border-l-2 border-border pl-3">
              <div className="text-sm">{product.name}</div>
              <div className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">SKU {product.barcode}</div>
            </div>
          </th>
          <td className="px-3 font-semibold">{product.quantity.toLocaleString()}</td>
          <td className="hidden px-3 text-muted-foreground sm:table-cell">{product.individualUnits.toLocaleString()}</td>
          <td className="px-3">{formatCurrency(product.stockValue)}</td>
          <td className={cn("hidden px-3 md:table-cell", product.needsReorder ? warning : "text-muted-foreground")}>
            {product.needsReorder ? "Yes" : "No"}
          </td>
          <td className={cn("px-4 sm:px-5", product.reorderCost ? warning : "text-muted-foreground")}>
            {formatCurrency(product.reorderCost)}
          </td>
        </tr>
      ))}
      {expanded && (
        <tr>
          <td colSpan={7} className="py-2 pl-8 sm:pl-10">
            <Link href={{ pathname: "/products", query: { category: category.id, view: "list" } }}
              prefetch={false} className="inline-flex items-center gap-1 text-xs font-medium hover:underline">
              View {category.name} in Products <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </td>
        </tr>
      )}
    </tbody>
  );
}
