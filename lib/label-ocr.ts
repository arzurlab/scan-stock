import { extractCaption } from "./label-caption";

async function createReader() {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr",
    workerBlobURL: false,
    errorHandler: () => {}, // Surface failures through the scan review dialog.
  });
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
  return worker;
}

export function createLabelReader() {
  let pending: ReturnType<typeof createReader> | undefined;
  function dispose() {
    void pending?.then(worker => worker.terminate()).catch(() => {});
    pending = undefined;
  }
  return {
    dispose,
    async read(canvas: HTMLCanvasElement) {
      const context = canvas.getContext("2d");
      if (!context) return "";
      const caption = extractCaption(context.getImageData(0, 0, canvas.width, canvas.height));
      if (!caption) return "";
      const crop = document.createElement("canvas");
      crop.width = caption.width;
      crop.height = caption.height;
      const ctx = crop.getContext("2d")!;
      const image = ctx.createImageData(crop.width, crop.height);
      for (const [i, value] of caption.pixels.entries()) {
        image.data.fill(value, i * 4, i * 4 + 3);
        image.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      pending ??= createReader();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          pending.then(worker => worker.recognize(crop)),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("Text recognition timed out")), 15000);
          }),
        ]);
        return result.data.confidence >= 55 ? result.data.text.trim() : "";
      } catch {
        dispose();
        return "";
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
