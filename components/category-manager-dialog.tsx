"use client";

import { useState } from "react";
import { Loader2, Plus, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createCategory, deleteCategory } from "@/actions/inventory";
import {
  CATEGORY_COLOR_OPTIONS,
  getCategoryColorClasses,
  type CategoryDTO,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface CategoryManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: CategoryDTO[];
  onCategoriesChange: (categories: CategoryDTO[]) => void;
}

export function CategoryManagerDialog({
  open,
  onOpenChange,
  categories,
  onCategoriesChange,
}: CategoryManagerDialogProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("emerald");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setCreating(true);
    try {
      const result = await createCategory({
        name: trimmed,
        color: color as "slate" | "emerald" | "sky" | "violet" | "amber" | "rose",
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const next = [...categories, result.data].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      onCategoriesChange(next);
      setName("");
      toast.success(`Added category "${result.data.name}"`);
    } catch {
      toast.error("Failed to create category.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(category: CategoryDTO) {
    setDeletingId(category.id);
    try {
      const result = await deleteCategory(category.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onCategoriesChange(categories.filter((c) => c.id !== category.id));
      toast.success(`Removed category "${category.name}"`);
    } catch {
      toast.error("Failed to delete category.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-4 w-4" />
            Manage Categories
          </DialogTitle>
          <DialogDescription>
            Organize your stock products into color-coded categories.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="space-y-3 border-b pb-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-cat-name">New Category Name</Label>
            <div className="flex gap-2">
              <Input
                id="new-cat-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Hardware, Cosmetics..."
                className="h-10 rounded-xl"
                required
              />
              <Button
                type="submit"
                disabled={creating || !name.trim()}
                className="h-10 shrink-0 rounded-xl px-4"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Plus className="mr-1 h-4 w-4" />
                    Add
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Color:
            </span>
            <div className="flex gap-1.5">
              {CATEGORY_COLOR_OPTIONS.map((key) => {
                const classes = getCategoryColorClasses(key);
                const selected = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`Select ${key} color`}
                    onClick={() => setColor(key)}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-full border-2 transition-transform active:scale-95",
                      selected
                        ? "border-foreground scale-110"
                        : "border-transparent"
                    )}
                  >
                    <span className={cn("h-4 w-4 rounded-full", classes.dot)} />
                  </button>
                );
              })}
            </div>
          </div>
        </form>

        <div className="space-y-2 pt-1">
          {categories.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No categories yet. Add one above.
            </p>
          ) : (
            categories.map((cat) => {
              const classes = getCategoryColorClasses(cat.color);
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/80 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn("h-3 w-3 shrink-0 rounded-full", classes.dot)}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {cat.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {cat.productCount}{" "}
                        {cat.productCount === 1 ? "product" : "products"} ·{" "}
                        {cat.totalUnits} units
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={deletingId === cat.id}
                    onClick={() => void handleDelete(cat)}
                    aria-label={`Delete ${cat.name}`}
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    {deletingId === cat.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
