export function piecePrefix(category: number, product: number) {
  if (category < 1 || category > 9999 || product < 1 || product > 999999) {
    throw new Error("Category or product code exceeds label capacity");
  }
  return String(category).padStart(4, "0") + String(product).padStart(6, "0");
}

export function formatPieceCode(code: string) {
  return code.replace(/^(\d{4})(\d{6})(\d{8})$/, "$1-$2-$3");
}

export function parsePieceCode(value: string) {
  const barcode = value.replace(/[ -]/g, "");
  if (!/^\d{18}$/.test(barcode)) return null;
  return {
    barcode,
    categoryCode: barcode.slice(0, 4),
    productCode: barcode.slice(4, 10),
    serial: barcode.slice(10),
  };
}

export function labelUnit(unitType: string) {
  return unitType.trim().toLowerCase() === "box" ? "Box" : "Piece";
}
