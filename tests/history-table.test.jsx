import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryTable } from "../components/history-table";

test("desktop and mobile history identify each editor and mark older rows", () => {
  const sample = {
    productName: "Water", barcode: "00123", category: "Drinks",
    type: "IN", quantityChanged: 1, resultingStock: 2, createdAt: "2026-12-23T08:00:00Z",
  };
  const rows = [
    { ...sample, id: "1", recordedByName: "Sok Dara" },
    { ...sample, id: "2", type: "OUT", recordedByName: "Chan Bopha", quantityChanged: -1, note: "Damaged seal" },
    { ...sample, id: "3", recordedByName: null },
  ];
  const html = renderToStaticMarkup(
    <HistoryTable initialTransactions={rows} categoryColors={{}} nextPage={null} />
  );
  expect(html.match(/Sok Dara/g)).toHaveLength(2);
  expect(html.match(/Chan Bopha/g)).toHaveLength(2);
  expect(html.match(/Reason:/g)).toHaveLength(2);
  expect(html.match(/Damaged seal/g)).toHaveLength(2);
  expect(html.match(/not recorded/gi)).toHaveLength(2);
  expect(html).toContain('aria-sort="descending"');
  expect(html.match(/aria-label="Sort Drinks in December 2026 by time, oldest first"/g)).toHaveLength(2);
  expect(html.match(/aria-label="Sort Drinks in December 2026 by action, IN first"/g)).toHaveLength(2);
});
