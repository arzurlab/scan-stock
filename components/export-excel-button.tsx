"use client";

import { useState } from "react";
import { Calendar, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const MONTHS = [
  { num: 1, label: "Jan" },
  { num: 2, label: "Feb" },
  { num: 3, label: "Mar" },
  { num: 4, label: "Apr" },
  { num: 5, label: "May" },
  { num: 6, label: "Jun" },
  { num: 7, label: "Jul" },
  { num: 8, label: "Aug" },
  { num: 9, label: "Sep" },
  { num: 10, label: "Oct" },
  { num: 11, label: "Nov" },
  { num: 12, label: "Dec" },
] as const;

interface ExportExcelButtonProps {
  defaultFrom?: string;
  defaultTo?: string;
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm" | "lg";
  label?: string;
  className?: string;
}

export function ExportExcelButton({
  variant = "outline",
  size = "default",
  label = "Export Excel",
  className,
}: ExportExcelButtonProps) {
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const yearOptions = [currentYear - 1, currentYear, currentYear + 1];

  const [open, setOpen] = useState(false);
  const [year, setYear] = useState<string>(String(currentYear));
  const [selectedMonths, setSelectedMonths] = useState<number[]>(
    MONTHS.map((m) => m.num)
  );
  const [downloading, setDownloading] = useState(false);

  const isAllSelected = selectedMonths.length === 12;

  function toggleMonth(monthNum: number) {
    setSelectedMonths((prev) => {
      if (prev.includes(monthNum)) {
        return prev.filter((m) => m !== monthNum);
      }
      return [...prev, monthNum].sort((a, b) => a - b);
    });
  }

  async function triggerDownload(monthsToExport: number[]) {
    if (monthsToExport.length === 0) {
      toast.error("Select at least one month to export.");
      return;
    }

    setDownloading(true);
    try {
      const params = new URLSearchParams();
      params.set("year", year);
      params.set(
        "months",
        monthsToExport.length === 12 ? "all" : monthsToExport.join(",")
      );

      const response = await fetch(`/api/export/excel?${params.toString()}`);
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Please sign in again to export reports.");
        }
        throw new Error("Export failed");
      }

      const blob = await response.blob();
      const contentDisposition = response.headers.get("Content-Disposition");
      const filenameMatch = contentDisposition?.match(/filename="([^"]+)"/);
      const filename =
        filenameMatch?.[1] ?? `inventory-report-${year}.xlsx`;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);

      toast.success(`Downloaded ${filename}`);
      setOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to export Excel report. Please try again."
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant={variant} size={size} className={className} />
        }
      >
        <Download className="mr-2 h-4 w-4" />
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-4 w-4" />
            Export Inventory Report (.xlsx)
          </DialogTitle>
          <DialogDescription>
            Includes <strong>Dashboard</strong>,{" "}
            <strong>Item Total Detail</strong>, and individual monthly tabs
            with live formulas and category subtotals.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Year picker + Quick actions */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                Year
              </span>
              <Select
                value={year}
                onValueChange={(value) => setYear(value ?? String(currentYear))}
              >
                <SelectTrigger className="h-9 w-24 rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedMonths([currentMonth])}
                className="h-8 rounded-lg px-2.5 text-xs"
              >
                This Month
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedMonths(MONTHS.map((m) => m.num))}
                className="h-8 rounded-lg px-2.5 text-xs"
              >
                All
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedMonths([])}
                className="h-8 rounded-lg px-2.5 text-xs text-muted-foreground"
              >
                Clear
              </Button>
            </div>
          </div>

          {/* Month selector grid */}
          <div className="grid grid-cols-4 gap-2">
            {MONTHS.map((m) => {
              const active = selectedMonths.includes(m.num);
              const isCurrent =
                Number(year) === currentYear && m.num === currentMonth;

              return (
                <button
                  key={m.num}
                  type="button"
                  onClick={() => toggleMonth(m.num)}
                  className={cn(
                    "relative flex h-10 items-center justify-center rounded-xl border text-xs font-semibold transition-all active:scale-95",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                  )}
                >
                  {m.label}
                  {isCurrent && (
                    <span
                      className={cn(
                        "absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full",
                        active ? "bg-emerald-400" : "bg-emerald-500"
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <p className="text-center text-xs text-muted-foreground">
            {selectedMonths.length === 0
              ? "No months selected"
              : isAllSelected
                ? `Exporting full year ${year} (Dashboard + Total + 12 months = 14 sheets)`
                : `Exporting ${selectedMonths.map((n) => MONTHS[n - 1].label).join(", ")} ${year} (${selectedMonths.length + 2} sheets)`}
          </p>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            disabled={downloading}
            onClick={() => void triggerDownload(MONTHS.map((m) => m.num))}
            className="h-10 w-full rounded-xl sm:w-auto"
          >
            {downloading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Full Year (14)
          </Button>
          <Button
            type="button"
            disabled={downloading || selectedMonths.length === 0}
            onClick={() => void triggerDownload(selectedMonths)}
            className="h-10 w-full rounded-xl sm:w-auto"
          >
            {downloading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Export Selected ({selectedMonths.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
