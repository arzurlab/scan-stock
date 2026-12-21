export type UserRole = "OWNER" | "EDITOR" | "VIEWER";

export const USER_ROLES: readonly UserRole[] = ["OWNER", "EDITOR", "VIEWER"] as const;

export const ROLE_META: Record<
  UserRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
  }
> = {
  OWNER: {
    label: "Owner",
    shortLabel: "Owner",
    description: "Full access: manage stock, products, exports, and team roles.",
    badgeClass:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800",
  },
  EDITOR: {
    label: "Editor",
    shortLabel: "Editor",
    description: "Can scan Stock In/Out, manage products & categories, and export.",
    badgeClass:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800",
  },
  VIEWER: {
    label: "Viewer",
    shortLabel: "Viewer",
    description: "Read-only: view dashboard, products, history, and export Excel.",
    badgeClass:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

export function normalizeRole(value: unknown): UserRole {
  if (value === "OWNER" || value === "EDITOR" || value === "VIEWER") {
    return value;
  }
  return "VIEWER";
}

export function canEditStock(role: unknown): boolean {
  const r = normalizeRole(role);
  return r === "OWNER" || r === "EDITOR";
}

export function canManageTeam(role: unknown): boolean {
  return normalizeRole(role) === "OWNER";
}

export interface TeamUserDTO {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}
