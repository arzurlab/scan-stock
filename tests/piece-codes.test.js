import { expect, test } from "bun:test";
import JsBarcode from "jsbarcode";
import { formatPieceCode, piecePrefix } from "../lib/piece-codes";

test("24 pieces share a category and product prefix with unique Code 128 labels", () => {
  const codes = Array.from({ length: 24 }, (_, i) =>
    piecePrefix(5, 8) + String(i + 1).padStart(8, "0")
  );
  expect(formatPieceCode(codes[0])).toBe("0005-000008-00000001");
  expect(formatPieceCode(codes[23])).toBe("0005-000008-00000024");
  const bars = codes.map(code => {
    const output = {};
    JsBarcode(output, code, { format: "CODE128C" });
    return output.encodings[0].data;
  });
  expect(new Set(bars).size).toBe(24);
  expect(piecePrefix(5, 9)).toBe("0005000009");
  expect(piecePrefix(6, 8)).toBe("0006000008");
  expect(() => piecePrefix(10000, 1)).toThrow();
  expect(() => piecePrefix(1, 1000000)).toThrow();
});
