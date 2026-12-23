"use client";

import { useState } from "react";
import { Check, Loader2, Pencil, Plus, Search, Tag, Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createCategory, deleteCategory, updateCategory } from "@/actions/inventory";
import { CATEGORY_COLOR_OPTIONS, getCategoryColorClasses, type CategoryDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyCode } from "@/components/copy-code";
import { categoryCode } from "@/lib/piece-codes";

interface CategoryManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: CategoryDTO[];
}

type Screen =
  | { mode: "list" | "create" }
  | { mode: "edit" | "delete"; category: CategoryDTO };

function categoryStats(category: CategoryDTO) {
  const { productCount, totalUnits } = category;
  return `${productCount} ${productCount === 1 ? "product" : "products"} · ${totalUnits.toLocaleString("en-US")} ${totalUnits === 1 ? "unit" : "units"}`;
}

export function CategoryManagerDialog({ open, onOpenChange, categories }: CategoryManagerDialogProps) {
  const [screen, setScreen] = useState<Screen>({ mode: "list" });
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState("emerald");
  const [labelUnit, setLabelUnit] = useState<CategoryDTO["labelUnit"]>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = "category" in screen ? screen.category : null;
  const deleting = screen.mode === "delete";
  const inUse = deleting && Boolean(selected?.productCount);
  const search = query.trim().toLowerCase();
  const matches = categories.filter(c => c.name.toLowerCase().includes(search) ||
    (c.code !== undefined && categoryCode(c.code).includes(search)));
  const trimmed = name.trim();
  const unchanged = selected && trimmed === selected.name && color === selected.color &&
    labelUnit === (selected.labelUnit ?? null);

  function show(next: Screen) {
    setError("");
    setName("category" in next ? next.category.name : "");
    setColor("category" in next ? next.category.color : "emerald");
    setLabelUnit("category" in next ? next.category.labelUnit ?? null : null);
    setScreen(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || inUse || screen.mode === "list") return;
    setBusy(true);
    setError("");
    try {
      const input = { name: trimmed, labelUnit, color: color as Parameters<typeof createCategory>[0]["color"] };
      const result = screen.mode === "delete"
        ? await deleteCategory(screen.category.id, screen.category.name)
        : screen.mode === "edit"
          ? await updateCategory(screen.category.id, screen.category.name, input)
          : await createCategory(input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(deleting ? "Category deleted" : selected ? "Category updated" : "Category added");
      setQuery("");
      show({ mode: "list" });
    } catch {
      setError("Could not save the change. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => {
      if (busy) return;
      if (!next) {
        show({ mode: "list" });
        setQuery("");
      }
      onOpenChange(next);
    }}>
      <DialogContent className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="shrink-0 border-b px-5 py-5 pr-12">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <span className={cn("grid size-9 place-items-center rounded-xl",
              deleting ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary")}>
              {deleting ? <Trash2 className="size-4" /> : <Tags className="size-5" />}
            </span>
            {screen.mode === "list" ? "Manage categories" : deleting ? "Delete category?" :
              selected ? "Edit category" : "New category"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {screen.mode === "list"
              ? `${categories.length} categories · ${categories.filter(c => c.productCount > 0).length} in use`
              : deleting
                ? inUse ? "This category still contains products." : "This permanently removes the empty category."
                : selected ? "Changes apply to all linked products. Printed barcodes stay valid."
                  : "Choose a name and color for this category."}
          </DialogDescription>
        </DialogHeader>

        {screen.mode === "list" ? (
          <>
            <div className="flex shrink-0 gap-2 px-4 py-3 sm:px-5">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden className="absolute top-3 left-3 size-4 text-muted-foreground" />
                <Input aria-label="Search categories" placeholder="Search name or code" value={query}
                  onChange={e => setQuery(e.target.value)} className="h-10 rounded-xl pl-9" />
              </div>
              <Button className="h-10 rounded-xl px-3" onClick={() => show({ mode: "create" })}>
                <Plus /> Add<span className="hidden sm:inline">category</span>
              </Button>
            </div>
            <ul aria-label="Categories" className="min-h-0 divide-y overflow-y-auto overscroll-contain border-t px-4 pb-2 sm:px-5">
              {matches.map(cat => (
                <li key={cat.id} className="flex items-center gap-2 py-3 sm:gap-3">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", getCategoryColorClasses(cat.color).badge)}>
                    <Tag className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="font-semibold [overflow-wrap:anywhere]">{cat.name}</p>
                      {cat.code !== undefined && <CopyCode label="Code" value={categoryCode(cat.code)} />}
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">{categoryStats(cat)} · {cat.labelUnit === "box" ? "Box labels" : cat.labelUnit === "pcs" ? "Piece labels" : "Product units"}</p>
                  </div>
                  <Button variant="outline" size="sm" title="Edit category" aria-label={`Edit ${cat.name}`}
                    className="size-9 rounded-lg sm:w-auto" onClick={() => show({ mode: "edit", category: cat })}>
                    <Pencil /><span className="hidden sm:inline">Edit</span>
                  </Button>
                  <Button variant="ghost" size="icon" title="Delete category" aria-label={`Delete ${cat.name}`}
                    className="rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => show({ mode: "delete", category: cat })}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
              {!matches.length && <li className="py-10 text-center text-muted-foreground">
                {categories.length ? "No matching categories" : "Add your first category to get started."}
              </li>}
            </ul>
          </>
        ) : (
          <form onSubmit={submit} className="min-h-0 space-y-5 overflow-y-auto p-5">
            {deleting && selected ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-muted/60 p-4">
                  <p className="font-semibold [overflow-wrap:anywhere]">{selected.name}</p>
                  <p className="text-xs text-muted-foreground">{categoryStats(selected)}</p>
                </div>
                {inUse && <p className="text-sm leading-relaxed">
                  Only empty categories can be deleted. You can rename this category to keep its products and piece labels together.
                </p>}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="category-name">Category name</Label>
                  <Input id="category-name" autoFocus required maxLength={80} disabled={busy}
                    value={name} placeholder="e.g. Office Supplies" className="h-11 rounded-xl"
                    onChange={e => { setName(e.target.value); setError(""); }} />
                </div>
                <fieldset disabled={busy} className="space-y-2">
                  <legend className="text-sm font-medium">One barcode identifies</legend>
                  <div className="flex flex-wrap gap-2">
                    {([null, "pcs", "box"] as const).map(unit => (
                      <Button key={unit ?? "default"} type="button" size="sm"
                        variant={labelUnit === unit ? "default" : "outline"}
                        aria-pressed={labelUnit === unit} onClick={() => setLabelUnit(unit)}>
                        {unit === null ? "Use product unit" : unit === "pcs" ? "One piece" : "One box"}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {labelUnit
                      ? "Saving sets the unit for every product in this category. Counts and existing codes stay the same."
                      : "Each product keeps its current unit. You can edit units individually."}
                  </p>
                </fieldset>
                <fieldset disabled={busy} className="space-y-2">
                  <legend className="text-sm font-medium">Category color</legend>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORY_COLOR_OPTIONS.map(key => (
                      <button key={key} type="button" title={key} aria-label={`Select ${key}`}
                        aria-pressed={color === key} onClick={() => setColor(key)}
                        className={cn("grid size-8 place-items-center rounded-full focus-visible:outline-offset-4",
                          getCategoryColorClasses(key).dot, color === key && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}>
                        {color === key && <Check className="size-4 text-white" strokeWidth={3} />}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className={cn("flex items-center gap-2 rounded-xl px-4 py-3 font-semibold", getCategoryColorClasses(color).badge)}>
                  <Tag className="size-4 shrink-0" />
                  <span className="[overflow-wrap:anywhere]">{trimmed || "Category preview"}</span>
                </div>
              </>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" type="button" disabled={busy} onClick={() => show({ mode: "list" })}>Cancel</Button>
              {inUse && selected ? (
                <Button type="button" onClick={() => show({ mode: "edit", category: selected })}>
                  <Pencil /> Edit category
                </Button>
              ) : (
                <Button type="submit" disabled={busy || (!deleting && (!trimmed || Boolean(unchanged)))}
                  className={deleting ? "bg-destructive text-white hover:bg-destructive/90" : ""}>
                  {busy && <Loader2 className="animate-spin" />}
                  {deleting ? "Delete category" : selected ? "Save changes" : "Add category"}
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
