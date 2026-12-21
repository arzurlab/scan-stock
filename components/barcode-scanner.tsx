"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  ScanLine,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { scanAdjustStock } from "@/actions/inventory";
import { playErrorFeedback, playSuccessFeedback } from "@/lib/sound";
import type {
  CategoryDTO,
  ProductDTO,
  TransactionAction,
  TransactionDTO,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductFormDialog } from "@/components/product-form-dialog";

const SCAN_COOLDOWN_MS = 1800;
const SCANNER_ELEMENT_ID = "scanstock-qr-reader";
const QTY_PRESETS = [1, 5, 10, 24] as const;

interface SessionLogItem {
  id: string;
  barcode: string;
  productName?: string;
  type: TransactionAction;
  quantity: number;
  resultingStock?: number;
  status: "success" | "error";
  message: string;
  time: string;
}

export function BarcodeScanner({
  categories = [],
}: {
  categories?: CategoryDTO[];
}) {
  const [mode, setMode] = useState<TransactionAction>("IN");
  const [quantity, setQuantity] = useState<number>(1);
  const [manualBarcode, setManualBarcode] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cooldownActive, setCooldownActive] = useState(false);

  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [registerDialogOpen, setRegisterDialogOpen] = useState(false);
  const [sessionLog, setSessionLog] = useState<SessionLogItem[]>([]);

  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
  const modeRef = useRef<TransactionAction>(mode);
  const quantityRef = useRef<number>(quantity);
  const isProcessingRef = useRef(false);
  const lastScanTimeRef = useRef<number>(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeAfterDialogRef = useRef(false);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    quantityRef.current = quantity;
  }, [quantity]);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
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

    scannerRef.current = null;
    setIsScanning(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const pauseCameraSafely = useCallback(() => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.getState() === 2) {
        instance.pause(true);
      }
    } catch {
      // Ignore pause errors
    }
  }, []);

  const resumeCameraSafely = useCallback(() => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.getState() === 3) {
        instance.resume();
      }
    } catch {
      // Ignore resume errors
    }
  }, []);

  const processBarcode = useCallback(
    async (rawBarcode: string, source: "camera" | "manual") => {
      const barcode = rawBarcode.trim();
      if (!barcode) return;

      const now = Date.now();
      if (source === "camera") {
        if (isProcessingRef.current) return;
        if (now - lastScanTimeRef.current < SCAN_COOLDOWN_MS) return;
        lastScanTimeRef.current = now;
        setCooldownActive(true);
        if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = setTimeout(() => {
          setCooldownActive(false);
        }, SCAN_COOLDOWN_MS);
      }

      isProcessingRef.current = true;
      setIsProcessing(true);

      const currentMode = modeRef.current;
      const currentQty = Math.max(1, quantityRef.current);
      const timeLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      try {
        const result = await scanAdjustStock({
          barcode,
          type: currentMode,
          quantity: currentQty,
        });

        if (result.ok) {
          playSuccessFeedback();
          const {
            product,
            transaction,
          }: { product: ProductDTO; transaction: TransactionDTO } = result.data;
          const sign = currentMode === "IN" ? "+" : "-";

          toast.success(
            `${product.name}: ${sign}${currentQty} (Stock: ${product.quantity})`,
            {
              description: `Barcode: ${product.barcode}`,
            }
          );

          setSessionLog((prev) => [
            {
              id: transaction.id,
              barcode: product.barcode,
              productName: product.name,
              type: currentMode,
              quantity: currentQty,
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
          toast.error(`Unknown barcode: ${barcode}`, {
            description: "Opening quick registration form.",
          });

          if (source === "camera" && scannerRef.current) {
            pauseCameraSafely();
            resumeAfterDialogRef.current = true;
          } else {
            resumeAfterDialogRef.current = false;
          }

          setUnknownBarcode(barcode);
          setRegisterDialogOpen(true);

          setSessionLog((prev) => [
            {
              id: `nf-${now}`,
              barcode,
              type: currentMode,
              quantity: currentQty,
              status: "error",
              message: "Unknown barcode — register product",
              time: timeLabel,
            },
            ...prev.slice(0, 14),
          ]);
          return;
        }

        toast.error(result.error);
        setSessionLog((prev) => [
          {
            id: `err-${now}`,
            barcode,
            productName: result.product?.name,
            type: currentMode,
            quantity: currentQty,
            resultingStock: result.product?.quantity,
            status: "error",
            message: result.error,
            time: timeLabel,
          },
          ...prev.slice(0, 14),
        ]);
      } catch {
        playErrorFeedback();
        toast.error("Network error while updating stock.");
      } finally {
        isProcessingRef.current = false;
        setIsProcessing(false);
      }
    },
    [pauseCameraSafely]
  );

  const startCamera = useCallback(async () => {
    if (isStarting || isScanning) return;
    setCameraError(null);
    setIsStarting(true);

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
        "html5-qrcode"
      );

      if (scannerRef.current) {
        await stopCamera();
      }

      const html5QrCode = new Html5Qrcode(SCANNER_ELEMENT_ID, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        verbose: false,
      });

      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: "environment" },
        {
          fps: 12,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const width = Math.min(Math.floor(viewfinderWidth * 0.8), 320);
            const height = Math.min(Math.floor(viewfinderHeight * 0.55), 180);
            return {
              width: Math.max(width, 200),
              height: Math.max(height, 120),
            };
          },
          aspectRatio: 1.333334,
        },
        (decodedText) => {
          void processBarcode(decodedText, "camera");
        },
        () => {}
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

  function handleDialogOpenChange(open: boolean) {
    setRegisterDialogOpen(open);
    if (!open && resumeAfterDialogRef.current) {
      resumeAfterDialogRef.current = false;
      lastScanTimeRef.current = Date.now();
      resumeCameraSafely();
    }
  }

  function handleProductRegistered(product: ProductDTO) {
    const timeLabel = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setSessionLog((prev) => [
      {
        id: `new-${product.id}-${Date.now()}`,
        barcode: product.barcode,
        productName: product.name,
        type: "IN",
        quantity: product.quantity,
        resultingStock: product.quantity,
        status: "success",
        message: `Registered new product (Stock: ${product.quantity})`,
        time: timeLabel,
      },
      ...prev.slice(0, 14),
    ]);
  }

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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)] lg:items-start lg:gap-6">
      {/* Left column on desktop: Camera Viewfinder */}
      <div className="space-y-4 lg:order-1">
        {/* Camera Viewfinder */}
        <Card className="overflow-hidden rounded-3xl border-border/80 bg-slate-950 shadow-xl shadow-slate-950/15">
          <CardContent className="p-0">
            <div className="relative min-h-[280px] w-full overflow-hidden bg-slate-950 sm:min-h-[340px] lg:min-h-[420px]">
            <div
              id={SCANNER_ELEMENT_ID}
              className="w-full overflow-hidden [&_video]:w-full [&_video]:object-cover"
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
                    EAN-13 · UPC-A · Code-128 · QR Code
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
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative h-36 w-64 max-w-[78%]">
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
                      ? "Updating stock..."
                      : cooldownActive
                        ? "Cooldown (1.8s)..."
                        : `Scanning • ${isStockIn ? "+" : "-"}${quantity} mode`}
                  </Badge>
                </div>
              </>
            )}
          </div>

          {/* Camera Action Bar */}
          <div className="grid grid-cols-1 gap-2 bg-slate-900/95 p-3 sm:grid-cols-[1fr_auto]">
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
                disabled={isStarting}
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
                  <FlashlightOff className="mr-2 h-5 w-5" />
                  Torch Off
                </>
              ) : (
                <>
                  <Flashlight className="mr-2 h-5 w-5" />
                  Torch
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      </div>

      {/* Right column on desktop: Mode Switcher, Manual Input, Session Activity */}
      <div className="space-y-4 lg:order-2">
        {/* Mode Switcher + Quantity Multiplier */}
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
              onValueChange={(value) => setMode(value as TransactionAction)}
              className="w-full"
            >
              <TabsList className="grid h-14 w-full grid-cols-2 rounded-2xl bg-muted/80 p-1.5">
                <TabsTrigger
                  value="IN"
                  className="h-full rounded-xl text-sm font-bold transition-all data-[state=active]:bg-emerald-600 data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-emerald-600/25 sm:text-base"
                >
                  <Plus className="mr-1.5 h-5 w-5 stroke-[2.5]" />
                  Stock In
                </TabsTrigger>
                <TabsTrigger
                  value="OUT"
                  className="h-full rounded-xl text-sm font-bold transition-all data-[state=active]:bg-rose-600 data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-rose-600/25 sm:text-base"
                >
                  <Minus className="mr-1.5 h-5 w-5 stroke-[2.5]" />
                  Stock Out
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {/* Quantity Stepper + Presets */}
            <div className="space-y-2.5 rounded-2xl bg-muted/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Qty per scan
                  </p>
                  <p
                    className={cn(
                      "text-xs font-bold",
                      isStockIn
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    )}
                  >
                    {isStockIn
                      ? `Adding +${quantity} unit${quantity === 1 ? "" : "s"}`
                      : `Removing -${quantity} unit${quantity === 1 ? "" : "s"}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="h-11 w-11 rounded-xl bg-card active:scale-95"
                  >
                    <Minus className="h-5 w-5" />
                  </Button>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100000}
                    value={quantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setQuantity(Number.isNaN(val) || val < 1 ? 1 : val);
                    }}
                    aria-label="Quantity multiplier"
                    className="h-11 w-16 rounded-xl bg-card text-center text-lg font-bold tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(100000, q + 1))}
                    className="h-11 w-11 rounded-xl bg-card active:scale-95"
                  >
                    <Plus className="h-5 w-5" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {QTY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuantity(preset)}
                    className={cn(
                      "h-8 rounded-lg text-xs font-semibold transition-all active:scale-95",
                      quantity === preset
                        ? isStockIn
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-rose-600 text-white shadow-xs"
                        : "bg-card text-muted-foreground hover:text-foreground border border-border/70"
                    )}
                  >
                    ×{preset}
                  </button>
                ))}
              </div>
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
                placeholder="Type or paste barcode number..."
                className="h-11 rounded-xl font-mono text-sm"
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
                ) : isStockIn ? (
                  `+${quantity}`
                ) : (
                  `-${quantity}`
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
                      {item.productName ?? item.barcode}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">{item.barcode}</span> ·{" "}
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
                    {item.type === "IN"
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

      {/* Unknown Barcode Quick Registration Dialog */}
      <ProductFormDialog
        open={registerDialogOpen}
        onOpenChange={handleDialogOpenChange}
        categories={categories}
        prefillBarcode={unknownBarcode ?? ""}
        defaultQuantity={mode === "IN" ? quantity : 0}
        title="Register Unknown Barcode"
        description={`Barcode "${unknownBarcode ?? ""}" is not in your inventory yet. Add it now to start tracking stock.`}
        onSuccess={handleProductRegistered}
      />
    </div>
  );
}
