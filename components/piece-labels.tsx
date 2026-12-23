"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Eye, Printer } from "lucide-react";
import { toast } from "sonner";
import { createPieceLabels, getPieceLabels } from "@/actions/inventory";
import { formatPieceCode, labelUnit } from "@/lib/piece-codes";
import type { ProductDTO } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CopyCode } from "@/components/copy-code";

type Piece = { barcode: string; inStock: boolean };
type Filter = "all" | "in" | "out";

// DYMO 30251 at 300 dpi. An 18-digit Code 128 C symbol spans 134 modules.
function drawLabel(svg: SVGSVGElement, sku: string, barcode: string, render: typeof import("jsbarcode")) {
  render(svg, barcode, {
    format: "CODE128C", width: 6, height: 156, displayValue: false,
    marginLeft: 123, marginRight: 123, marginTop: 92, marginBottom: 90,
  });

  function caption(value: string, baseline: number, size: number) {
    const text = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", "50%");
    text.setAttribute("y", String(baseline));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("font-family", "Arial, sans-serif");
    text.setAttribute("font-size", String(size));
    text.setAttribute("fill", "black");
    text.textContent = value;
    svg.appendChild(text);
    if (text.getComputedTextLength() > 900) {
      text.setAttribute("textLength", "900");
      text.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  }

  caption(sku, 71, 54);
  caption(barcode, 305, 48);
}

function downloadLabels(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function printLabels(product: ProductDTO, pieces: Piece[], download = false) {
  const { default: render } = await import("jsbarcode");
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0";
  frame.title = "Print piece labels";
  document.body.appendChild(frame);
  const page = frame.contentDocument!;
  page.head.appendChild(page.createElement("meta")).setAttribute("charset", "utf-8");
  page.title = product.name;
  const style = page.createElement("style");
  style.textContent = `
    @page { size: 3.5in 1.125in; margin: 0 }
    body { margin: 0 }
    section { break-inside: avoid }
    section + section { break-before: page }
    svg { display: block; width: 3.5in; height: 1.125in }
  `;
  page.head.appendChild(style);
  try {
    for (const { barcode } of pieces) {
      const label = page.createElement("section");
      const svg = page.createElementNS("http://www.w3.org/2000/svg", "svg");
      label.append(svg);
      page.body.appendChild(label);
      drawLabel(svg, product.barcode, barcode, render);
    }
    if (download) {
      const file = new Blob(["<!doctype html>", page.documentElement.outerHTML], { type: "text/html;charset=utf-8" });
      downloadLabels(file, `labels-${pieces[0].barcode}.html`);
      frame.remove();
      return;
    }
    frame.contentWindow!.addEventListener("afterprint", () => frame.remove(), { once: true });
    frame.contentWindow!.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}

export function PiecePreview({ piece, sku, unitType }: { piece: Piece; sku: string; unitType: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let active = true;
    import("jsbarcode").then(({ default: render }) => {
      if (active && svg.current) {
        drawLabel(svg.current, sku, piece.barcode, render);
      }
    }).catch(() => {
      if (active) toast.error("Could not draw the barcode. Use the number below.");
    });
    return () => { active = false; };
  }, [piece.barcode, sku]);

  return (
    <div className="rounded-xl border bg-white px-2 pb-3 text-center text-slate-950">
      <svg ref={svg} role="img" aria-label={`SKU ${sku}, ${labelUnit(unitType)} code ${piece.barcode}`}
        className="peer mx-auto block aspect-[28/9] h-auto w-full empty:hidden" />
      <code className="hidden select-all peer-empty:block">{piece.barcode}</code>
      <p className={piece.inStock ? "text-xs font-semibold text-emerald-700" : "text-xs font-semibold text-slate-600"}>
        {piece.inStock ? "In stock" : "Not in stock"}
      </p>
    </div>
  );
}

export function PieceLabels({ product, compact, canEdit }: {
  product: ProductDTO;
  compact?: boolean;
  canEdit: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [count, setCount] = useState("1");
  const [cursors, setCursors] = useState([""]);
  const [batch, setBatch] = useState(false);
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const unit = labelUnit(product.unitType).toLowerCase();
  const viewer = unit === "box" ? "View boxes" : "View pieces";

  async function load(nextFilter: Filter, nextCursors = [""], position = 0) {
    const id = ++request.current;
    setBusy(true);
    try {
      const data = await getPieceLabels(product.id, nextCursors.at(-1), nextFilter);
      if (id !== request.current) return;
      setIndex(Math.max(0, Math.min(position, data.length - 1)));
      setFilter(nextFilter);
      setPieces(data);
      setCursors(nextCursors);
      setBatch(false);
    } catch {
      toast.error("Could not load labels.");
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  async function generate() {
    setBusy(true);
    try {
      const result = await createPieceLabels(product.id, Number(count));
      if (!result.ok) return toast.error(result.error);
      const { first, count: size } = result.data;
      const serial = Number(first.slice(10));
      setPieces(Array.from({ length: size }, (_, i) => ({
        barcode: first.slice(0, 10) + String(serial + i).padStart(8, "0"),
        inStock: false,
      })));
      setBatch(true);
      setIndex(0);
      setCursors([""]);
      setCount("1");
      toast.success(`Labels ready. Scan each ${unit} in when received.`);
    } catch {
      toast.error("Could not confirm label creation. Check All before trying again.");
    } finally {
      setBusy(false);
    }
  }

  function print(rows: Piece[]) {
    printLabels(product, rows).catch(() => toast.error("Could not print labels."));
  }

  const visible = pieces.slice(0, 100);
  async function exportLabels(format: "html" | "xlsx") {
    setExporting(true);
    try {
      if (format === "html") {
        await printLabels(product, visible, true);
      } else {
        const { labelWorkbook } = await import("@/lib/label-export");
        downloadLabels(await labelWorkbook(product, visible), `codes-${visible[0].barcode}.xlsx`);
      }
    } catch {
      toast.error("Could not download labels. Please try again.");
    } finally {
      setExporting(false);
    }
  }
  const current = visible[index];
  const offset = (cursors.length - 1) * 100;
  const total = batch ? visible.length : filter === "all" ? product.lastSerial
    : filter === "in" ? product.quantity : product.lastSerial - product.quantity;
  const previousPage = () => load(filter, cursors.slice(0, -1), 99);
  const nextPage = () => load(filter, [...cursors, pieces[99].barcode]);

  const refreshPieces = useEffectEvent(async () => {
    if (!open || busy) return;
    const id = ++request.current;
    const first = pieces[0]?.barcode;
    const after = batch && first
      ? first.slice(0, 10) + String(Number(first.slice(10)) - 1).padStart(8, "0")
      : cursors.at(-1);
    try {
      const rows = await getPieceLabels(product.id, after, batch ? "all" : filter);
      if (id !== request.current) return;
      if (!rows.length && cursors.length > 1) {
        await load(filter);
        return;
      }
      const next = batch ? rows.slice(0, pieces.length) : rows;
      setPieces(next);
      setIndex(previous => {
        const match = next.findIndex(row => row.barcode === pieces[previous]?.barcode);
        return match >= 0 && match < 100 ? match : Math.max(0, Math.min(previous, next.length - 1));
      });
    } catch {
      toast.error("Could not refresh piece status. Reopen the viewer to retry.");
    }
  });

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => void refreshPieces(), 150);
    return () => clearTimeout(timer);
  }, [open, product.updatedAt]);

  useEffect(() => {
    if (!busy && open) {
      list.current?.children[index]?.scrollIntoView({ block: "nearest" });
    }
  }, [busy, open, index]);

  return (
    <>
      <Button variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "sm"}
        title={viewer} aria-label={`${viewer} for ${product.name}`}
        className="h-9 rounded-xl" onClick={() => { setOpen(true); void load("all"); }}>
        <Eye />{!compact && viewer}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="pr-6 break-words">{product.name}</DialogTitle>
            <DialogDescription>
              {product.category} · {product.quantity} in stock · {product.lastSerial} labels
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-1">
            <CopyCode label="SKU" value={product.barcode} />
            <p className="text-xs text-muted-foreground">
              Scan the SKU to receive a new {unit}. {canEdit && "To print before receiving, generate labels below."}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {(["all", "in", "out"] as const).map(key => (
              <Button key={key} size="sm" disabled={busy} onClick={() => load(key)}
                variant={!batch && filter === key ? "secondary" : "ghost"}>
                {{ all: "All", in: "In stock", out: "Not in stock" }[key]}
              </Button>
            ))}
          </div>
          {batch && <strong>New labels ({visible.length})</strong>}
          {!busy && current && (
            <div className="space-y-2">
              <PiecePreview key={current.barcode} piece={current} sku={product.barcode} unitType={product.unitType} />
              <CopyCode label="Barcode" value={current.barcode} />
              <div className="flex items-center justify-between gap-1">
                <Button size="sm" variant="outline" disabled={!offset && !index}
                  onClick={() => index ? setIndex(index - 1) : previousPage()}>
                  <ChevronLeft /> Previous
                </Button>
                <span aria-live="polite" className="text-xs font-medium tabular-nums">
                  {offset + index + 1} of {total}
                </span>
                <Button size="sm" variant="outline" disabled={index === pieces.length - 1}
                  onClick={() => index === 99 ? nextPage() : setIndex(index + 1)}>
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
          <div ref={list} className="max-h-[24dvh] divide-y overflow-y-auto">
            {busy ? <p>Loading…</p> : !visible.length ? <p>No labels in this group.</p> :
              visible.map((piece, i) => (
                <div key={piece.barcode} className={index === i ? "flex items-center rounded-lg bg-muted" : "flex items-center"}>
                  <button type="button" aria-pressed={index === i} onClick={() => setIndex(i)}
                    className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-1 p-2.5 hover:bg-muted/60">
                    <code className="text-xs">{formatPieceCode(piece.barcode)}</code>
                    <span className={piece.inStock ? "text-xs text-emerald-600" : "text-xs text-muted-foreground"}>
                      {piece.inStock ? "In stock" : "Not in stock"}
                    </span>
                  </button>
                  {canEdit && <Button size="icon-sm" variant="ghost" aria-label={`Print ${piece.barcode}`} onClick={() => print([piece])}>
                    <Printer />
                  </Button>}
                </div>
              ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {cursors.length > 1 && <Button disabled={busy} variant="outline" onClick={previousPage}>Previous page</Button>}
            {pieces.length > 100 && <Button disabled={busy} variant="outline" onClick={nextPage}>Next page</Button>}
            {canEdit && <Button disabled={busy || !visible.length} onClick={() => print(visible)}>
              <Printer /> Print visible ({visible.length})
            </Button>}
          </div>
          {canEdit && <details className="space-y-2 rounded-xl bg-muted/60 p-3" open={!product.lastSerial || undefined}>
            <summary className="cursor-pointer font-semibold">Labels for new arrivals</summary>
            <div className="flex gap-2">
              <Input type="number" min={1} max={100} value={count} aria-label="New label count"
                onChange={e => setCount(e.target.value)} className="w-24" />
              <Button disabled={busy} onClick={generate}>Generate labels</Button>
            </div>
            <p className="text-xs text-muted-foreground">Generate up to 100 at once. Stock increases only after scanning in.</p>
          </details>}
          {canEdit && !busy && visible.length > 0 && (
            <div className="space-y-2 rounded-xl border p-3">
              <p className="text-sm font-semibold">Print on another machine</p>
              <p className="text-xs text-muted-foreground">
                Open the HTML file in a browser and print at 100% on 3.5 × 1.125 inch labels.
                For label software, import the Excel Barcode column as text and use Code 128.
                Each barcode includes 4 category digits, 6 product digits and 8 serial digits.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={exporting} onClick={() => exportLabels("html")}>
                  <Download /> Labels ({visible.length})
                </Button>
                <Button size="sm" variant="outline" disabled={exporting} onClick={() => exportLabels("xlsx")}>
                  <Download /> Excel ({visible.length})
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
