import { BaseLoggger, Html5QrcodeSupportedFormats } from "html5-qrcode/esm/core";
import { ZXingHtml5QrcodeDecoder } from "html5-qrcode/esm/zxing-html5-qrcode-decoder";
import { locateBars } from "./label-caption";

// Dark surfaces outside the label can confuse the full-frame decoder.
// Retry the same frame with white margins, still requiring a valid Code 128 checksum.
export function createLabelRetry() {
  const decoder = new ZXingHtml5QrcodeDecoder(
    [Html5QrcodeSupportedFormats.CODE_128], false, new BaseLoggger(false)
  );
  const strip = document.createElement("canvas");
  const ctx = strip.getContext("2d", { willReadFrequently: true });
  let lastAttempt = -Infinity;
  return async (frame: HTMLCanvasElement) => {
    const now = performance.now();
    if (!ctx || now - lastAttempt < 300) return;
    lastAttempt = now;
    const source = frame.getContext("2d");
    if (!source) return;
    const bars = locateBars(source.getImageData(0, 0, frame.width, frame.height));
    if (!bars) return;
    const margin = Math.ceil(bars.moduleWidth * 12);
    strip.width = bars.span + 2 * margin;
    strip.height = 48;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, strip.width, strip.height);
    ctx.drawImage(frame, bars.left - 2, bars.y - 24, bars.span + 4, 48,
      margin - 2, 0, bars.span + 4, 48);
    return (await decoder.decodeAsync(strip)).text;
  };
}
