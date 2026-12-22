// The stock label is Code 128 C. Its 9 digit pairs, start, checksum and
// stop patterns contain 37 dark bars. Find them before cropping the SKU.
export function locateBars(frame: Pick<ImageData, "data" | "width" | "height">) {
  const { data, width, height } = frame;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) >> 2;
  }

  for (let offset = 0; offset < height; offset += 4) {
    const y = Math.floor((height + (offset % 8 ? offset : -offset)) / 2);
    const row = gray.subarray(y * width, (y + 1) * width);
    const low = Math.min(...row);
    const high = Math.max(...row);
    if (high - low < 45) continue;
    const threshold = (low + high) / 2;
    const runs = [];
    for (let x = 0; x < width; x++) {
      if (row[x] >= threshold) continue;
      const start = x;
      while (x < width && row[x] < threshold) x++;
      runs.push({ start, end: x });
    }
    for (let i = 0; i + 37 <= runs.length; i++) {
      const left = runs[i].start;
      const right = runs[i + 36].end;
      const span = right - left;
      const moduleWidth = span / 134;
      const quietZone = Math.min(left - (runs[i - 1]?.end ?? 0), (runs[i + 37]?.start ?? width) - right);
      if (moduleWidth < 1.5 || quietZone < 5 * moduleWidth) continue;
      const bars = runs.slice(i, i + 37);
      if (bars.some(bar => bar.end - bar.start > moduleWidth * 5)) continue;
      return { left, right, span, moduleWidth, quietZone, y, threshold, gray };
    }
  }
  return null;
}

export function extractCaption(frame: Pick<ImageData, "data" | "width" | "height">) {
  const found = locateBars(frame);
  if (!found) return null;
  const { width } = frame;
  const { left, right, span, moduleWidth, y, threshold, gray } = found;
  // Estimate the top edge in two bands to compensate for a tilted label.
  function top(from: number, to: number) {
    for (let j = y; j >= 0; j--) {
      let changes = 0;
      for (let x = from + 1; x < to; x++) {
        const k = j * width + x;
        if ((gray[k] < threshold) !== (gray[k - 1] < threshold)) changes++;
      }
      if (changes < 7) return j;
    }
    return 0;
  }
  const band = Math.round(span / 4);
  const a = top(left, left + band);
  const b = top(right - band, right);
  const slope = (b - a) / (span - band);
  const topAt = (x: number) => Math.round(a + slope * (x - left - band / 2));
  if (Math.min(topAt(left), topAt(right)) < span * 0.065) return null;

  const margin = Math.floor(Math.min(span * 0.075, found.quietZone * 0.55));
  const start = Math.max(0, left - margin);
  const w = Math.min(width, right + margin) - start;
  const h = Math.round(span * 0.105);
  const pixels = new Uint8ClampedArray(w * h).fill(255);
  const inkByRow = new Uint16Array(h);
  for (let x = 0; x < w; x++) {
    const end = topAt(start + x) - Math.ceil(moduleWidth * 0.6);
    for (let j = 0; j < h; j++) {
      const sourceY = end - h + j;
      if (sourceY >= 0) {
        pixels[j * w + x] = (gray[sourceY * width + start + x] - threshold) * 2 + 128;
        if (pixels[j * w + x] < 128) inkByRow[j]++;
      }
    }
  }
  // Short labels may show a strip of background above the printed line.
  let startRow = 0;
  for (let j = 0; j < h / 2; j++) {
    if (inkByRow[j] > w * 0.7) startRow = j + 1;
  }
  if (startRow) {
    while (startRow < h / 2 && inkByRow[startRow] > w * 0.01) startRow++;
    pixels.fill(255, 0, (startRow + 2) * w);
  }
  const ink = inkByRow.slice(Math.max(startRow, Math.round(h * 0.15)), Math.round(h * 0.9))
    .reduce((sum, n) => sum + n, 0);
  return ink < h * h * 0.025 ? null : { pixels, width: w, height: h };
}
