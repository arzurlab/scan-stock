"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { createProduct, updateProduct } from "@/actions/inventory";
import { getCategoryColorClasses, type CategoryDTO, type ProductDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const DEFAULT_FALLBACK_CATEGORIES = [
  "General",
  "Electronics",
  "Beverages",
  "Groceries",
  "Office Supplies",
];

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProduct?: ProductDTO | null;
  categories?: CategoryDTO[];
  prefillBarcode?: string;
  defaultQuantity?: number;
  title?: string;
  description?: string;
  onSuccess?: (product: ProductDTO) => void;
}

interface ProductFormBodyProps {
  initialProduct?: ProductDTO | null;
  categories?: CategoryDTO[];
  prefillBarcode: string;
  defaultQuantity: number;
  onClose: () => void;
  onSuccess?: (product: ProductDTO) => void;
}

function ProductFormBody({
  initialProduct,
  categories,
  prefillBarcode,
  defaultQuantity,
  onClose,
  onSuccess,
}: ProductFormBodyProps) {
  const isEditing = Boolean(initialProduct);

  const availableOptions =
    categories && categories.length > 0
      ? categories.map((c) => ({ name: c.name, color: c.color }))
      : DEFAULT_FALLBACK_CATEGORIES.map((name) => ({ name, color: "slate" }));

  const [barcode, setBarcode] = useState(
    initialProduct?.barcode ?? prefillBarcode
  );
  const [name, setName] = useState(initialProduct?.name ?? "");
  const [category, setCategory] = useState(
    initialProduct?.category ?? availableOptions[0]?.name ?? "General"
  );
  const [customCategoryMode, setCustomCategoryMode] = useState(
    Boolean(
      initialProduct?.category &&
        !availableOptions.some((o) => o.name === initialProduct.category)
    )
  );
  const [quantity, setQuantity] = useState(
    String(initialProduct?.quantity ?? defaultQuantity)
  );
  const [lowStockThreshold, setLowStockThreshold] = useState(
    String(initialProduct?.lowStockThreshold ?? 5)
  );
  const [unitPrice, setUnitPrice] = useState(
    String(initialProduct?.unitPrice ?? "0.00")
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    const payload = {
      barcode: barcode.trim(),
      name: name.trim(),
      category: category.trim() || "General",
      quantity: Number(quantity),
      lowStockThreshold: Number(lowStockThreshold),
      unitPrice: Number(unitPrice),
    };

    try {
      const result =
        isEditing && initialProduct
          ? await updateProduct(initialProduct.id, payload)
          : await createProduct(payload);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        isEditing
          ? `Updated "${result.data.name}"`
          : `Added "${result.data.name}" (${result.data.quantity} in stock)`
      );
      onClose();
      onSuccess?.(result.data);
    } catch {
      toast.error("Something went wrong while saving the product.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="prod-barcode">Barcode</Label>
        <Input
          id="prod-barcode"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          placeholder="e.g. 0123456789012"
          required
          autoComplete="off"
          className="h-11 rounded-xl font-mono"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="prod-name">Product Name</Label>
        <Input
          id="prod-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. AA Alkaline Batteries (4-pack)"
          required
          className="h-11 rounded-xl"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="prod-category">Category</Label>
          <button
            type="button"
            onClick={() => {
              setCustomCategoryMode((prev) => {
                if (prev && availableOptions[0]) {
                  setCategory(availableOptions[0].name);
                } else {
                  setCategory("");
                }
                return !prev;
              });
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            {customCategoryMode ? (
              "Choose existing"
            ) : (
              <>
                <Plus className="h-3 w-3" />
                New category
              </>
            )}
          </button>
        </div>

        {customCategoryMode ? (
          <Input
            id="prod-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Type new category name..."
            required
            className="h-11 rounded-xl"
          />
        ) : (
          <Select
            value={category}
            onValueChange={(value) => setCategory(value ?? "General")}
          >
            <SelectTrigger id="prod-category" className="h-11 w-full rounded-xl">
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {availableOptions.map((opt) => {
                const classes = getCategoryColorClasses(opt.color);
                return (
                  <SelectItem key={opt.name} value={opt.name}>
                    <span className="flex items-center gap-2">
                      <span
                        className={cn("h-2.5 w-2.5 rounded-full", classes.dot)}
                      />
                      {opt.name}
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="prod-qty">Quantity</Label>
          <Input
            id="prod-qty"
            type="number"
            min={0}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
            className="h-11 rounded-xl"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prod-threshold">Low Alert</Label>
          <Input
            id="prod-threshold"
            type="number"
            min={0}
            step={1}
            value={lowStockThreshold}
            onChange={(e) => setLowStockThreshold(e.target.value)}
            required
            className="h-11 rounded-xl"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prod-price">Unit Price ($)</Label>
          <Input
            id="prod-price"
            type="number"
            min={0}
            step="0.01"
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
            required
            className="h-11 rounded-xl"
          />
        </div>
      </div>

      <DialogFooter className="pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={submitting}
          className="h-11 rounded-xl"
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting} className="h-11 rounded-xl">
          {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isEditing ? "Save Changes" : "Register Product"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ProductFormDialog({
  open,
  onOpenChange,
  initialProduct,
  categories,
  prefillBarcode = "",
  defaultQuantity = 0,
  title,
  description,
  onSuccess,
}: ProductFormDialogProps) {
  const isEditing = Boolean(initialProduct);
  const formKey = `${initialProduct?.id ?? "new"}-${prefillBarcode}-${defaultQuantity}-${open ? "open" : "closed"}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {title ?? (isEditing ? "Edit Product" : "Register New Product")}
          </DialogTitle>
          <DialogDescription>
            {description ??
              (isEditing
                ? "Update product details or adjust the current stock level."
                : "Add a new barcode item to your inventory.")}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <ProductFormBody
            key={formKey}
            initialProduct={initialProduct}
            categories={categories}
            prefillBarcode={prefillBarcode}
            defaultQuantity={defaultQuantity}
            onClose={() => onOpenChange(false)}
            onSuccess={onSuccess}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
