// The stock label is Code 128 C. Its 9 digit pairs, start, checksum and
// stop patterns contain 37 dark bars. Search from the center out for the retry decoder.
export function locateBars(frame: Pick<ImageData, "data" | "width" | "height">) {
  const { data, width, height } = frame;
  const row = new Uint8Array(width);
  for (let offset = 0; offset < height; offset += 4) {
    const y = Math.floor((height + (offset % 8 ? offset : -offset)) / 2);
    let low = 255, high = 0;
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      const gray = (data[i] + 2 * data[i + 1] + data[i + 2]) >> 2;
      row[x] = gray;
      low = Math.min(low, gray);
      high = Math.max(high, gray);
    }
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
      return { left, span, moduleWidth, y };
    }
  }
  return null;
}
