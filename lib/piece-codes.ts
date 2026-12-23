export function categoryCode(code: number) {
  return String(code).padStart(4, "0");
}

export function productCode(code: number) {
  return String(code).padStart(6, "0");
}

export function piecePrefix(category: number, product: number) {
  if (category < 1 || category > 9999 || product < 1 || product > 999999) {
    throw new Error("Category or product code exceeds label capacity");
  }
  return categoryCode(category) + productCode(product);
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
