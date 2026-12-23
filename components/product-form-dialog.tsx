"use client";


import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { createProduct, updateProduct } from "@/actions/inventory";
import {
  formatStockBreakdown,
  getCategoryColorClasses,
  UNIT_TYPE_OPTIONS,
  type CategoryDTO,
  type ProductDTO,
} from "@/lib/types";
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

const PACK_PRESETS = [
  { label: "Single (1/pc)", unitType: "pcs", unitsPerBox: "1" },
  { label: "250ml Can (48/box)", unitType: "can", unitsPerBox: "48" },
  { label: "500ml Btl (24/box)", unitType: "bottle", unitsPerBox: "24" },
  { label: "Pair (1/pair)", unitType: "pair", unitsPerBox: "1" },
] as const;

interface ProductFormDialogProps {
  canAddStock?: boolean;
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
  canAddStock: boolean;
  initialProduct?: ProductDTO | null;
  categories?: CategoryDTO[];
  prefillBarcode: string;
  defaultQuantity: number;
  onClose: () => void;
  onSuccess?: (product: ProductDTO) => void;
}

function ProductFormBody({
  canAddStock,
  initialProduct,
  categories,
  prefillBarcode,
  defaultQuantity,
  onClose,
  onSuccess,
}: ProductFormBodyProps) {
  const isEditing = Boolean(initialProduct);
  const categoryLocked = Boolean(initialProduct?.lastSerial);

  const availableOptions = categories ?? [];

  const [barcode, setBarcode] = useState(
    initialProduct?.barcode ?? prefillBarcode
  );
  const [name, setName] = useState(initialProduct?.name ?? "");
  const [category, setCategory] = useState(
    initialProduct?.category ?? availableOptions[0]?.name ?? ""
  );
  const [customCategoryMode, setCustomCategoryMode] = useState(
    availableOptions.length === 0 || Boolean(
      initialProduct?.category &&
        !availableOptions.some((o) => o.name === initialProduct.category)
    )
  );
  const [productUnit, setUnitType] = useState(
    initialProduct?.unitType ?? "pcs"
  );
  const categoryUnit = availableOptions.find(option => option.name === category.trim())?.labelUnit;
  const unitType = categoryUnit ?? productUnit;
  const [unitsPerBox, setUnitsPerBox] = useState(
    String(initialProduct?.unitsPerBox ?? 1)
  );
  const [quantity, setQuantity] = useState(
    String(initialProduct?.quantity ?? defaultQuantity)
  );
  const [addition, setAddition] = useState("");
  const adding = isEditing && canAddStock;
  const addQuantity = adding ? Number(addition) : 0;
  const resultingQuantity = Number(quantity) + addQuantity;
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
      unitType: unitType.trim() || "pcs",
      unitsPerBox: Math.max(1, Number(unitsPerBox) || 1),
      quantity: Number(quantity),
      lowStockThreshold: Number(lowStockThreshold),
      unitPrice: Number(unitPrice),
    };

    try {
      const result =
        isEditing && initialProduct
          ? await updateProduct(initialProduct.id, { ...payload, addQuantity })
          : await createProduct(payload);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        addQuantity > 0
          ? `Added ${addQuantity} to ${result.data.name}. Now in stock: ${result.data.quantity}.`
          : isEditing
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
        <Label htmlFor="prod-barcode">Product reference (SKU)</Label>
        <Input
          id="prod-barcode"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          placeholder="Leave blank to generate a reference"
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
          placeholder="e.g. Mineral Water 250ml, Cotton T-Shirt..."
          required
          className="h-11 rounded-xl"
        />
      </div>

      <div className="space-y-2 rounded-xl border border-border/70 bg-muted/35 p-3">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-semibold">Packaging &amp; Unit</Label>
          <span className="text-[11px] text-muted-foreground">
            Quick presets
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PACK_PRESETS.map((preset) => {
            const active =
              unitType === preset.unitType && unitsPerBox === preset.unitsPerBox;
            return (
              <button
                key={preset.label}
                disabled={!!categoryUnit && categoryUnit !== preset.unitType}
                type="button"
                onClick={() => {
                  setUnitType(preset.unitType);
                  setUnitsPerBox(preset.unitsPerBox);
                }}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div className="space-y-1">
            <Label htmlFor="prod-unit-type" className="text-xs">
              {categoryUnit ? "Unit set by category" : "Unit Type"}
            </Label>
            <Select
              value={unitType}
              disabled={!!categoryUnit}
              onValueChange={(value) => setUnitType(value ?? "pcs")}
            >
              <SelectTrigger id="prod-unit-type" className="h-10 w-full rounded-xl bg-background">
                <SelectValue placeholder="Unit type" />
              </SelectTrigger>
              <SelectContent>
                {UNIT_TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="prod-units-per-box" className="text-xs">
              Units per Box
            </Label>
            <Input
              id="prod-units-per-box"
              type="number"
              min={1}
              max={10000}
              step={1}
              value={unitsPerBox}
              onChange={(e) => setUnitsPerBox(e.target.value)}
              required
              className="h-10 rounded-xl bg-background tabular-nums"
            />
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="prod-category">Category</Label>
          <button
            hidden={categoryLocked || !availableOptions.length}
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
            readOnly={categoryLocked}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Type new category name..."
            required
            className="h-11 rounded-xl"
          />
        ) : (
          <Select
            value={category}
            disabled={categoryLocked}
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
          <Label htmlFor="prod-qty">{adding ? "Add stock" : `Quantity (${unitType})`}</Label>
          <Input
            id="prod-qty"
            readOnly={isEditing && !canAddStock}
            type="number"
            min={0}
            max={adding ? Math.max(0, 1_000_000 - Number(quantity)) : undefined}
            step={1}
            inputMode="numeric"
            placeholder={adding ? "0" : undefined}
            value={adding ? addition : quantity}
            onChange={(e) => adding ? setAddition(e.target.value) : setQuantity(e.target.value)}
            required={!adding}
            aria-describedby={adding ? "stock-preview" : undefined}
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

      {adding && (
        <div id="stock-preview" aria-live="polite" className="rounded-xl bg-muted/60 px-3 py-2 text-sm tabular-nums">
          In stock <strong>{quantity} {unitType}</strong>
          {addQuantity > 0 && Number.isInteger(addQuantity) && (
            <span className="ml-2">→ After saving <strong>{resultingQuantity} {unitType}</strong></span>
          )}
        </div>
      )}

      {Number(unitsPerBox) > 1 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Pack summary:{" "}
          <span className="font-semibold text-foreground">
            {formatStockBreakdown(
              Math.max(0, resultingQuantity || 0),
              unitType,
              Math.max(1, Number(unitsPerBox) || 1)
            )}
          </span>{" "}
          · {unitsPerBox} per box
        </p>
      )}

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
  canAddStock = false,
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
                ? canAddStock
                  ? "Enter only the units you’re adding. Saving creates a label for each new unit. Use Stock Out to remove units."
                  : "Scan labels to change stock. The category is fixed once labels are issued."
                : "Opening stock gets one label per piece or box. Print them from Products.")}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <ProductFormBody
            canAddStock={canAddStock}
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
