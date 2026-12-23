import type { TransactionDTO } from "./types";

export type HistoryEntry = TransactionDTO & { category: string };
export type HistoryOrder = "newest" | "oldest" | "IN" | "OUT";

export function orderHistory(rows: HistoryEntry[], order: HistoryOrder) {
  return [...rows].sort((a, b) => {
    if ((order === "IN" || order === "OUT") && a.type !== b.type) {
      return a.type === order ? -1 : 1;
    }
    const elapsed = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return order === "oldest" ? elapsed : -elapsed;
  });
}

const timeZone = "Asia/Phnom_Penh";
const monthFormat = new Intl.DateTimeFormat("en-US", {
  timeZone, month: "long", year: "numeric",
});
export const historyTime = new Intl.DateTimeFormat("en-US", {
  timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

// The query returns newest first. Map insertion order preserves both month
// order and the order of scans inside each category after filtering.
export function groupHistory(entries: HistoryEntry[]) {
  const months = new Map<string, Map<string, HistoryEntry[]>>();
  for (const entry of entries) {
    const month = monthFormat.format(new Date(entry.createdAt));
    const categories = months.get(month) ?? new Map<string, HistoryEntry[]>();
    months.set(month, categories);
    const category = entry.category.trim() || "Uncategorized";
    const rows = categories.get(category) ?? [];
    rows.push(entry);
    categories.set(category, rows);
  }
  return Array.from(months, ([month, categories]) => ({
    month,
    categories: Array.from(categories).sort(([a], [b]) =>
      a.localeCompare(b, "en", { numeric: true, sensitivity: "base" })
    ),
  }));
}
