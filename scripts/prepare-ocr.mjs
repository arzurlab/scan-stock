import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const resolve = createRequire(import.meta.url).resolve;
mkdirSync("public/ocr", { recursive: true });
for (const asset of [
  "tesseract.js/dist/worker.min.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  ...["", "simd-", "relaxedsimd-"].map(variant =>
    `tesseract.js-core/tesseract-core-${variant}lstm.wasm.js`
  ),
]) {
  copyFileSync(resolve(asset), `public/ocr/${asset.split("/").at(-1)}`);
}
