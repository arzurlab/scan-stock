"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  History,
  LayoutDashboard,
  Package,
  ScanBarcode,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: LayoutDashboard },
  { href: "/scan", label: "Scan", icon: ScanBarcode, featured: true },
  { href: "/products", label: "Products", icon: Package },
  { href: "/history", label: "History", icon: History },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  if (pathname.startsWith("/login")) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 lg:hidden">
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto mx-auto grid h-16 max-w-md grid-cols-4 items-center rounded-2xl border border-border/80 bg-card/90 px-1.5 shadow-[0_8px_30px_rgb(15,23,42,0.12)] backdrop-blur-xl supports-[backdrop-filter]:bg-card/80 dark:shadow-[0_8px_30px_rgb(0,0,0,0.5)]"
      >
        {NAV_ITEMS.map((item) => {
          const { href, label, icon: Icon } = item;
          const isFeatured = "featured" in item && item.featured;
          const isActive =
            href === "/" ? pathname === "/" : pathname.startsWith(href);

          if (isFeatured) {
            return (
              <Link
                key={href}
                href={href}
                className="flex h-12 flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform"
              >
                <span
                  className={cn(
                    "flex h-10 w-14 items-center justify-center rounded-xl transition-all",
                    isActive
                      ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30"
                      : "bg-slate-900 text-white shadow-sm hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400"
                  )}
                >
                  <Icon className="h-5 w-5 stroke-[2.2]" />
                </span>
                <span
                  className={cn(
                    "text-[10px] font-semibold leading-none",
                    isActive
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-foreground"
                  )}
                >
                  {label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-all active:scale-95",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-10 items-center justify-center rounded-lg transition-colors",
                  isActive && "bg-primary/10 text-primary"
                )}
              >
                <Icon className={cn("h-[18px] w-[18px]", isActive && "stroke-[2.4]")} />
              </span>
              <span className={cn("leading-none", isActive && "font-semibold")}>
                {label}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
