import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductList } from "../components/product-list";
import { PieceLabels } from "../components/piece-labels";

const products = [0, 3, 26].map(quantity => ({
  id: String(quantity), barcode: "000" + quantity,
  name: "Warehouse drinking water 500 ml multipack " + quantity,
  quantity, category: "Beverages", lowStockThreshold: 5,
  unitType: "bottle", unitsPerBox: 12, unitPrice: 1.25,
}));

function renderList(canEdit) {
  return renderToStaticMarkup(
    <ProductList products={products} colorByCategory={new Map()} canEdit={canEdit}
      onEdit={() => {}} onDelete={() => {}} />
  );
}

test("list renders stock states, pack sizes and product-specific actions", () => {
  const html = renderList(true);
  for (const label of ["In Stock", "Low Stock", "Out of Stock", "2 boxes + 2", "$1.25"]) {
    expect(html).toContain(label);
  }
  for (const product of products) {
    expect(html).toContain("View pieces for " + product.name);
    expect(html).toContain(product.barcode);
    expect(html).toContain("Edit " + product.name);
    expect(html).toContain("Delete " + product.name);
  }
});

test("box products identify their serialized labels as boxes", () => {
  const product = { ...products[0], unitType: "box" };
  const html = renderToStaticMarkup(<PieceLabels product={product} canEdit />);
  expect(html).toContain("View boxes for " + product.name);
});

test("read-only list omits the actions column and edit controls", () => {
  const html = renderList(false);
  expect(html).toContain("View pieces for " + products[0].name);
  expect(html).not.toContain("Actions");
  expect(html).not.toContain("Edit product");
  expect(html).not.toContain("Delete product");
});

test("grouped cards show a labeled piece viewer for editors and viewers", () => {
  for (const canEdit of [true, false]) {
    const html = renderToStaticMarkup(<PieceLabels product={products[2]} canEdit={canEdit} />);
    expect(html).toContain("View pieces for " + products[2].name);
    expect(html).toContain(">View pieces</button>");
  }
});
