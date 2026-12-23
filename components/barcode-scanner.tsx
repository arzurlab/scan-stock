"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Keyboard,
  Loader2,
  Minus,
  Plus,
  Printer,
  ScanLine,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getCategories, previewStock, scanAdjustStock } from "@/actions/inventory";
import { ProductFormDialog } from "@/components/product-form-dialog";
import { broadcastInventoryUpdate } from "@/hooks/use-inventory-sync";
import { playErrorFeedback, playSuccessFeedback } from "@/lib/sound";
import { labelUnit, parsePieceCode } from "@/lib/piece-codes";
import type {
  ProductDTO,
  StockReview,
  TransactionAction,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PiecePreview, printLabels } from "@/components/piece-labels";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const SCAN_COOLDOWN_MS = 1800;
const SCANNER_ELEMENT_ID = "scanstock-qr-reader";
// html5-qrcode sizes its decode canvas from the reader's layout width.
// Scale only the preview so a phone-sized screen retains the narrow Code 128 bars.
const READER_WIDTH = 1080;
const SCAN_ASPECT = 3;
const CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: "environment" },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
  advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
};

interface SessionLogItem {
  id: string;
  barcode: string;
  productName?: string;
  sku?: string;
  category?: string;
  unit?: string;
  type: TransactionAction;
  quantity: number;
  resultingStock?: number;
  status: "success" | "error";
  message: string;
  time: string;
}

export function BarcodeScanner() {
  const [mode, setMode] = useState<TransactionAction>("IN");
  const [manualBarcode, setManualBarcode] = useState("");
  const [unknownPiece, setUnknownPiece] = useState("");
  const [review, setReview] = useState<StockReview | null>(null);
  const pendingReview = useRef<StockReview | null>(null);
  const stockOutReason = useRef<HTMLInputElement>(null);
  const [registration, setRegistration] = useState<{
    sku: string;
    categories: Awaited<ReturnType<typeof getCategories>>;
  } | null>(null);
  const [receipt, setReceipt] = useState<{ product: ProductDTO; barcode: string } | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cooldownActive, setCooldownActive] = useState(false);

  const [sessionLog, setSessionLog] = useState<SessionLogItem[]>([]);

  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<TransactionAction>(mode);
  const isProcessingRef = useRef(false);
  const lastScanTimeRef = useRef<number>(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const reader = readerRef.current;
    const viewport = reader?.parentElement;
    if (!reader || !viewport) return;
    const resize = () => {
      reader.style.transform = `scale(${viewport.clientWidth / READER_WIDTH})`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) {
      setIsScanning(false);
      setTorchOn(false);
      setTorchSupported(false);
      return;
    }

    try {
      const state = instance.getState();
      if (state === 2 || state === 3) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors if stream was already closed
    }

    try {
      instance.clear();
    } catch {
      // Ignore clear errors
    }

    setIsScanning(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCooldown = useCallback(() => {
    lastScanTimeRef.current = Date.now();
    setCooldownActive(true);
    if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = setTimeout(() => setCooldownActive(false), SCAN_COOLDOWN_MS);
  }, []);

  const closeReview = useCallback(() => {
    pendingReview.current = null;
    setReview(null);
    if (scannerRef.current) startCooldown();
  }, [startCooldown]);

  const processBarcode = useCallback(
    async (rawBarcode: string, source: "camera" | "manual" | "confirm") => {
      const barcode = rawBarcode.trim();
      if (!barcode || isProcessingRef.current) return;
      const confirmation = pendingReview.current;
      // Camera callbacks outlive the render that opened the dialog.
      if (confirmation && source !== "confirm") return;
      if (!confirmation && source === "confirm") return;
      const label = parsePieceCode(barcode);

      const now = Date.now();
      if (source === "camera") {
        if (now - lastScanTimeRef.current < SCAN_COOLDOWN_MS) return;
        startCooldown();
      }

      isProcessingRef.current = true;
      setIsProcessing(true);

      const currentMode = confirmation?.type ?? modeRef.current;
      const timeLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      try {
        let result: Awaited<ReturnType<typeof scanAdjustStock>>;
        if (!confirmation) {
          const instance = scannerRef.current;
          const preview = await previewStock(barcode, currentMode);
          if (source === "camera" && instance !== scannerRef.current) return;
          if (preview.ok) {
            pendingReview.current = preview.data;
            setReview(preview.data);
            return;
          }
          result = preview;
        } else {
          result = await scanAdjustStock({
            barcode,
            type: currentMode,
            confirmation,
            note: currentMode === "OUT" ? stockOutReason.current?.value : undefined,
          });
        }

        if (result.ok) {
          const { product, transaction, generated } = result.data;
          if (generated) {
            // A SKU can be reused. Stop decoding until the next deliberate scan.
            setReceipt({ product, barcode: transaction.barcode });
            if (scannerRef.current) await stopCamera();
          }
          playSuccessFeedback();
          broadcastInventoryUpdate();
          const sign = currentMode === "IN" ? "+" : "-";
          const actualDelta = Math.abs(transaction.quantityChanged);

          if (!generated) toast.success(
            `${product.name}: ${sign}${actualDelta} (Stock: ${product.quantity})`,
            {
              description: `${product.category} · SKU ${product.barcode} · ${labelUnit(product.unitType)} ${transaction.barcode}`,
            }
          );

          setSessionLog((prev) => [
            {
              id: transaction.id,
              barcode: transaction.barcode,
              productName: product.name,
              sku: product.barcode,
              category: product.category,
              unit: labelUnit(product.unitType),
              type: currentMode,
              quantity: actualDelta,
              resultingStock: product.quantity,
              status: "success",
              message: `New stock: ${product.quantity}`,
              time: timeLabel,
            },
            ...prev.slice(0, 14),
          ]);
          return;
        }

        playErrorFeedback();
        if (result.code === "NOT_FOUND") {
          if (scannerRef.current) await stopCamera();
          if (label) {
            setUnknownPiece(barcode);
          } else {
            const categories = await getCategories().catch(() => undefined);
            if (categories) setRegistration({ sku: barcode, categories });
            else toast.error(result.error);
          }
        } else {
          toast.error(result.error);
        }
        setSessionLog((prev) => [
          {
            id: `err-${now}`,
            barcode: label?.barcode ?? barcode,
            productName: result.product?.name,
            sku: result.product?.barcode,
            category: result.product?.category,
            unit: result.product && labelUnit(result.product.unitType),
            type: currentMode,
            quantity: 1,
            resultingStock: result.product?.quantity,
            status: "error",
            message: result.error,
            time: timeLabel,
          },
          ...prev.slice(0, 14),
        ]);
      } catch {
        if (scannerRef.current) await stopCamera();
        playErrorFeedback();
        toast.error(!confirmation
          ? "Could not look up the product. Scan again."
          : "Scan could not be confirmed. Check History before retrying.");
      } finally {
        if (confirmation) closeReview();
        isProcessingRef.current = false;
        setIsProcessing(false);
      }
    },
    [stopCamera, startCooldown, closeReview]
  );

  const startCamera = useCallback(async () => {
    if (isStarting || isScanning) return;
    setCameraError(null);
    setIsStarting(true);

    try {
      const [{ Html5Qrcode, Html5QrcodeSupportedFormats }, { createLabelRetry }] = await Promise.all([
        import("html5-qrcode"), import("@/lib/label-retry"),
      ]);
      const retry = createLabelRetry();

      if (scannerRef.current) {
        await stopCamera();
      }

      const html5QrCode = new Html5Qrcode(SCANNER_ELEMENT_ID, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        verbose: false,
      });

      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: "environment" },
        {
          fps: 10,
          videoConstraints: CAMERA_CONSTRAINTS,
          disableFlip: true,
          qrbox: (width, height) => ({
            width,
            height: Math.min(height, Math.round(width / 2)),
          }),
        },
        (decodedText) => {
          if (scannerRef.current === html5QrCode) void processBarcode(decodedText, "camera");
        },
        () => {
          if (isProcessingRef.current || pendingReview.current || scannerRef.current !== html5QrCode) return;
          const frame = readerRef.current?.querySelector("canvas");
          if (!frame) return;
          void retry(frame).then(text => {
            if (text && parsePieceCode(text) && scannerRef.current === html5QrCode) {
              void processBarcode(text, "camera");
            }
          }).catch(() => {}); // No valid label in this frame.
        }
      );

      setIsScanning(true);

      try {
        const capabilities = html5QrCode.getRunningTrackCameraCapabilities();
        const torchFeature = capabilities?.torchFeature?.();
        setTorchSupported(Boolean(torchFeature?.isSupported?.()));
      } catch {
        setTorchSupported(false);
      }
    } catch (error) {
      scannerRef.current = null;
      setIsScanning(false);
      const msg =
        error instanceof Error ? error.message : "Unable to access camera.";
      setCameraError(
        msg.includes("NotAllowed") || msg.toLowerCase().includes("permission")
          ? "Camera permission denied. Allow camera access in your browser settings or use manual input below."
          : "Could not start the rear camera. Make sure you are on HTTPS or localhost, or use manual input below."
      );
      toast.error("Camera could not be started.");
    } finally {
      setIsStarting(false);
    }
  }, [isScanning, isStarting, processBarcode, stopCamera]);

  const toggleTorch = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance || !isScanning) return;

    const nextTorch = !torchOn;
    try {
      const capabilities = instance.getRunningTrackCameraCapabilities();
      const torchFeature = capabilities?.torchFeature?.();
      if (torchFeature && torchFeature.isSupported()) {
        await torchFeature.apply(nextTorch);
        setTorchOn(nextTorch);
        return;
      }

      await instance.applyVideoConstraints({
        advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      toast.error("Flashlight is not supported on this device/camera.");
      setTorchSupported(false);
      setTorchOn(false);
    }
  }, [isScanning, torchOn]);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
      void stopCamera();
    };
  }, [stopCamera]);

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualBarcode.trim()) return;
    const code = manualBarcode.trim();
    setManualBarcode("");
    await processBarcode(code, "manual");
  }

  const isStockIn = mode === "IN";
  const accentCorner = isStockIn ? "border-emerald-400" : "border-rose-400";
  const accentLine = isStockIn
    ? "bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.9)]"
    : "bg-rose-400 shadow-[0_0_16px_rgba(251,113,133,0.9)]";

  return (
    <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)] lg:items-start lg:gap-6">
      {/* Left column on desktop: Camera Viewfinder */}
      <div className="space-y-3 sm:space-y-4 lg:order-1">
        {/* Camera Viewfinder */}
        <Card className="overflow-hidden rounded-2xl border-border/80 bg-slate-950 shadow-xl shadow-slate-950/15 sm:rounded-3xl">
          <CardContent className="p-0">
            <div className="relative flex aspect-[4/3] min-h-[220px] w-full items-center justify-center overflow-hidden bg-slate-950">
              <div
                ref={readerRef}
                id={SCANNER_ELEMENT_ID}
                style={{ width: READER_WIDTH }}
                className="shrink-0"
              />

            {!isScanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 px-6 text-center text-slate-200">
                <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-white/5 ring-1 ring-white/10">
                  <ScanLine
                    className={cn(
                      "h-9 w-9",
                      isStockIn ? "text-emerald-400" : "text-rose-400"
                    )}
                  />
                  <span
                    className={cn(
                      "absolute left-2 top-2 h-3.5 w-3.5 rounded-tl-md border-l-2 border-t-2",
                      accentCorner
                    )}
                  />
                  <span
                    className={cn(
                      "absolute right-2 top-2 h-3.5 w-3.5 rounded-tr-md border-r-2 border-t-2",
                      accentCorner
                    )}
                  />
                  <span
                    className={cn(
                      "absolute bottom-2 left-2 h-3.5 w-3.5 rounded-bl-md border-b-2 border-l-2",
                      accentCorner
                    )}
                  />
                  <span
                    className={cn(
                      "absolute bottom-2 right-2 h-3.5 w-3.5 rounded-br-md border-b-2 border-r-2",
                      accentCorner
                    )}
                  />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">
                    Rear Camera Ready
                  </p>
                  <p className="text-xs text-slate-400">
                    {isStockIn ? "Product SKU or piece / box label" : "18-digit piece or box label"}
                  </p>
                </div>
                {cameraError && (
                  <p className="mt-1 max-w-xs rounded-xl bg-rose-500/20 px-3.5 py-2.5 text-xs text-rose-200 ring-1 ring-rose-500/30">
                    {cameraError}
                  </p>
                )}
              </div>
            )}

            {isScanning && (
              <>
                {/* Animated targeting overlay */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
                  style={{ aspectRatio: SCAN_ASPECT }}
                >
                  <div className="absolute inset-x-[6%] inset-y-0">
                    <span
                      className={cn(
                        "absolute left-0 top-0 h-6 w-6 rounded-tl-xl border-l-4 border-t-4",
                        accentCorner
                      )}
                    />
                    <span
                      className={cn(
                        "absolute right-0 top-0 h-6 w-6 rounded-tr-xl border-r-4 border-t-4",
                        accentCorner
                      )}
                    />
                    <span
                      className={cn(
                        "absolute bottom-0 left-0 h-6 w-6 rounded-bl-xl border-b-4 border-l-4",
                        accentCorner
                      )}
                    />
                    <span
                      className={cn(
                        "absolute bottom-0 right-0 h-6 w-6 rounded-br-xl border-b-4 border-r-4",
                        accentCorner
                      )}
                    />
                    {!cooldownActive && !isProcessing && (
                      <div className="absolute inset-x-3 inset-y-2 overflow-hidden">
                        <div
                          className={cn(
                            "h-0.5 w-full rounded-full animate-scan-line",
                            accentLine
                          )}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-black/70 px-3 py-1 text-center text-xs text-white">
                  {isStockIn ? "Center the SKU or unit barcode." : "Center the piece or box barcode."}
                </p>

                {/* Live status pill */}
                <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                  <Badge
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold shadow-lg backdrop-blur-md",
                      isProcessing
                        ? "bg-amber-500 text-white"
                        : cooldownActive
                          ? "bg-slate-900/90 text-slate-100 ring-1 ring-white/15"
                          : isStockIn
                            ? "bg-emerald-600/95 text-white"
                            : "bg-rose-600/95 text-white"
                    )}
                  >
                    {isProcessing
                      ? "Checking stock..."
                      : cooldownActive
                        ? "Cooldown (1.8s)..."
                        : `Scanning • ${isStockIn ? "+" : "-"}1 mode`}
                  </Badge>
                </div>
              </>
            )}
          </div>

          {/* Camera Action Bar */}
          <div className="grid grid-cols-[1fr_auto] gap-2 bg-slate-900/95 p-2.5 sm:p-3">
            {isScanning ? (
              <Button
                type="button"
                variant="destructive"
                size="lg"
                onClick={() => void stopCamera()}
                className="h-12 w-full rounded-xl bg-rose-600 text-base font-semibold text-white hover:bg-rose-500"
              >
                <CameraOff className="mr-2 h-5 w-5" />
                Stop Camera
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                onClick={() => void startCamera()}
                disabled={isStarting || isProcessing}
                className={cn(
                  "h-12 w-full rounded-xl text-base font-semibold text-white shadow-lg transition-all",
                  isStockIn
                    ? "bg-emerald-500 shadow-emerald-600/25 hover:bg-emerald-400"
                    : "bg-rose-500 shadow-rose-600/25 hover:bg-rose-400"
                )}
              >
                {isStarting ? (
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                ) : (
                  <Camera className="mr-2 h-5 w-5" />
                )}
                Start Camera
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={!isScanning || !torchSupported}
              onClick={() => void toggleTorch()}
              className={cn(
                "h-12 rounded-xl border-white/15 px-4 text-white hover:bg-white/10 hover:text-white disabled:text-slate-500",
                torchOn
                  ? "bg-amber-400/20 border-amber-400/50 text-amber-300"
                  : "bg-white/5"
              )}
              title={
                !isScanning
                  ? "Start the camera to use flashlight"
                  : !torchSupported
                    ? "Flashlight not supported on this device"
                    : "Toggle flashlight"
              }
            >
              {torchOn ? (
                <>
                  <FlashlightOff className="h-5 w-5 sm:mr-2" />
                  <span className="hidden sm:inline">Torch Off</span>
                </>
              ) : (
                <>
                  <Flashlight className="h-5 w-5 sm:mr-2" />
                  <span className="hidden sm:inline">Torch</span>
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      </div>

      {/* Right column on desktop: Mode Switcher, Manual Input, Session Activity */}
      <div className="space-y-4 lg:order-2">
        {/* Scan direction */}
        <Card
          className={cn(
            "overflow-hidden rounded-3xl border-2 transition-colors shadow-sm",
            isStockIn
              ? "border-emerald-500/35 bg-gradient-to-b from-emerald-500/[0.05] to-card"
              : "border-rose-500/35 bg-gradient-to-b from-rose-500/[0.05] to-card"
          )}
        >
          <CardContent className="space-y-4 p-3.5 sm:p-4">
            <Tabs
              value={mode}
              onValueChange={(value) => { if (!isProcessing && !review) setMode(value as TransactionAction); }}
              className="w-full"
            >
              <TabsList className="grid h-14 w-full grid-cols-2 rounded-2xl bg-muted/80 p-1.5">
                <TabsTrigger
                  value="IN"
                  disabled={isProcessing}
                  className="h-full rounded-xl text-sm font-bold transition-all data-[state=active]:bg-emerald-600 data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-emerald-600/25 sm:text-base"
                >
                  <Plus className="mr-1.5 h-5 w-5 stroke-[2.5]" />
                  Stock In
                </TabsTrigger>
                <TabsTrigger
                  value="OUT"
                  disabled={isProcessing}
                  className="h-full rounded-xl text-sm font-bold transition-all data-[state=active]:bg-rose-600 data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-rose-600/25 sm:text-base"
                >
                  <Minus className="mr-1.5 h-5 w-5 stroke-[2.5]" />
                  Stock Out
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="space-y-1 rounded-xl bg-muted/60 p-4 text-sm">
              <p className="font-semibold">Confirm one piece or box</p>
              <p className="text-muted-foreground">
                {isStockIn
                  ? "Scan an existing label to return a unit, or scan a product SKU to receive a new one. Check the product and tap Confirm."
                  : "Scan the 18-digit barcode, check the product, then tap Confirm to remove one unit."}
              </p>
            </div>
          </CardContent>
        </Card>

      {/* Manual Barcode Input */}
      <Card className="rounded-2xl border-border/80">
        <CardContent className="p-3.5 sm:p-4">
          <form onSubmit={handleManualSubmit} className="space-y-2.5">
            <label
              htmlFor="manual-barcode-input"
              className="flex items-center gap-2 text-xs font-semibold text-muted-foreground"
            >
              <Keyboard className="h-4 w-4" />
              Manual Barcode Entry
            </label>
            <div className="flex gap-2">
              <Input
                id="manual-barcode-input"
                value={manualBarcode}
                onChange={(e) => setManualBarcode(e.target.value)}
                placeholder={isStockIn ? "SKU or piece / box code" : "0001-000001-00000001"}
                className="h-11 rounded-xl font-mono text-base sm:text-sm"
                autoComplete="off"
              />
              <Button
                type="submit"
                disabled={isProcessing || !manualBarcode.trim()}
                className={cn(
                  "h-11 min-w-[76px] rounded-xl px-4 font-bold text-white",
                  isStockIn
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-rose-600 hover:bg-rose-500"
                )}
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Check"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Session Activity */}
      {sessionLog.length > 0 && (
        <Card className="overflow-hidden rounded-2xl border-border/80">
          <div className="border-b border-border/70 px-4 py-3">
            <h2 className="text-sm font-semibold">Session Activity</h2>
          </div>
          <CardContent className="divide-y divide-border/70 p-0">
            {sessionLog.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {item.status === "success" ? (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600">
                      <XCircle className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {item.productName ?? "Label scan"}{item.category && ` · ${item.category}`}
                    </p>
                    {item.sku && <p className="break-all text-xs">SKU <code>{item.sku}</code></p>}
                    <p className="break-words text-xs text-muted-foreground">
                      {item.unit ?? "Scanned"} code <code>{item.barcode}</code>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.message}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <Badge
                    variant={item.type === "IN" ? "default" : "destructive"}
                    className={cn(
                      "rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums",
                      item.type === "IN" &&
                        "bg-emerald-600 text-white hover:bg-emerald-600"
                    )}
                  >
                    {item.status === "error" ? "No change" : item.type === "IN"
                      ? `+${item.quantity}`
                      : `-${item.quantity}`}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {item.time}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      </div>
      <ProductFormDialog
        open={registration !== null}
        onOpenChange={open => { if (!open) setRegistration(null); }}
        prefillBarcode={registration?.sku}
        categories={registration?.categories}
        title="Unknown SKU"
        description="Register this SKU only for a new product. Leave opening stock at zero to receive it with your next scan."
        onSuccess={product => {
          broadcastInventoryUpdate();
          if (product.quantity === 0) setManualBarcode(product.barcode);
          else toast.info("Opening stock is already counted. Print the labels from Products.");
        }}
      />
      <Dialog open={!!review} onOpenChange={open => {
        if (!open && !isProcessingRef.current) closeReview();
      }}>
        {review && <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm stock {review.type === "IN" ? "in" : "out"}</DialogTitle>
            <DialogDescription>
              {review.type === "OUT" ? "Remove" : "Add"} 1 {labelUnit(review.product.unitType).toLowerCase()}{" "}
              {review.type === "OUT" ? "from" : "to"} stock?
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-1 rounded-xl bg-muted p-4 text-sm">
            <p className="break-words text-lg font-semibold">{review.product.name}</p>
            <p className="break-all">SKU <code>{review.product.barcode}</code></p>
            {review.lastSerial === undefined
              ? <p className="break-all text-muted-foreground">Barcode <code>{review.barcode}</code></p>
              : <p className="text-muted-foreground">A new label will be ready to print.</p>}
          </div>
          {review.type === "OUT" && (
            <label className="grid gap-2 text-sm font-medium">
              Stock-out reason (optional)
              <Input
                ref={stockOutReason}
                maxLength={240}
                disabled={isProcessing}
                placeholder="e.g. Sold, damaged, or returned to supplier"
              />
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <DialogClose render={<Button variant="outline" className="h-12" disabled={isProcessing} />}>Cancel</DialogClose>
            <Button className={cn("h-12 text-white", review.type === "IN"
              ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700")} disabled={isProcessing}
              onClick={() => void processBarcode(review.barcode, "confirm")}>
              {isProcessing ? "Saving..." : "Confirm"}
            </Button>
          </div>
        </DialogContent>}
      </Dialog>
      <Dialog open={!!unknownPiece} onOpenChange={open => { if (!open) setUnknownPiece(""); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unknown piece or box label</DialogTitle>
            <DialogDescription>
              The scanner read <code className="break-all">{unknownPiece}</code>, but this label
              isn’t registered. Stock hasn’t changed.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            For an item already counted, find its SKU in Products, open View pieces or View boxes and
            print its existing label. For a new arrival, enter the product SKU in Stock In.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUnknownPiece("")}>Close</Button>
            <Link href="/products" className="self-center px-3 text-sm font-medium underline">Open Products</Link>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={receipt !== null} onOpenChange={open => { if (!open) setReceipt(null); }}>
        {receipt && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>New {labelUnit(receipt.product.unitType).toLowerCase()} received</DialogTitle>
              <DialogDescription>
                {receipt.product.name} · {receipt.product.quantity} now in stock
              </DialogDescription>
            </DialogHeader>
            <PiecePreview sku={receipt.product.barcode} unitType={receipt.product.unitType} piece={{ barcode: receipt.barcode, inStock: true }} />
            <p className="text-sm text-muted-foreground">
              Attach this label to the new {labelUnit(receipt.product.unitType).toLowerCase()}. Stock has already increased by one.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReceipt(null)}>Done</Button>
              <Button onClick={() => printLabels(receipt.product, [{ barcode: receipt.barcode, inStock: true }])
                .catch(() => toast.error("Could not print. Reprint the label from Products."))}>
                <Printer /> Print label
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
