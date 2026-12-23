import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductList } from "../components/product-list";
import { PieceLabels } from "../components/piece-labels";
import { ProductsManager } from "../components/products-manager";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

const products = [0, 3, 26].map(quantity => ({
  id: String(quantity), barcode: "000" + quantity, code: quantity + 1,
  name: "Warehouse drinking water 500 ml multipack " + quantity,
  quantity, category: "Beverages", lowStockThreshold: 5,
  unitType: "bottle", unitsPerBox: 12, unitPrice: 1.25,
}));

function renderList(canEdit) {
  return renderToStaticMarkup(
    <ProductList products={products} colorByCategory={new Map()} categoryCodes={new Map([["Beverages", 9]])} canEdit={canEdit}
      onEdit={() => {}} onDelete={() => {}} />
  );
}

test("dashboard category links open a filtered list without changing the default grid", () => {
  const categories = [
    { id: "c1", name: "Beverages", productCount: 3, totalUnits: 29, color: "sky", code: 1 },
    { id: "c2", name: "Shirts", productCount: 1, totalUnits: 0, color: "slate", code: 2 },
  ];
  const shirt = { ...products[0], id: "shirt", name: "Blue T-shirt", category: "Shirts" };
  function render(query) {
    return renderToStaticMarkup(
      <AppRouterContext.Provider value={{}}>
        <SearchParamsContext.Provider value={new URLSearchParams(query)}>
          <ProductsManager initialProducts={[...products, shirt]} initialCategories={categories} canEdit={false} />
        </SearchParamsContext.Provider>
      </AppRouterContext.Provider>
    );
  }
  const list = render("category=c2&view=list");
  expect(list).toContain('aria-label="Products"');
  expect(list).toContain(shirt.name);
  expect(list).not.toContain(products[0].name);
  expect(list).not.toContain("Edit product");
  const grid = render("");
  expect(grid).not.toContain('aria-label="Products"');
  expect(grid).toContain(shirt.name);
  expect(grid).toContain(products[0].name);
});

test("list renders stock states, pack sizes and product-specific actions", () => {
  const html = renderList(true);
  expect(html).toContain('aria-label="Copy Category 0009"');
  expect(html).toContain('aria-label="Copy Product 000027"');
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
