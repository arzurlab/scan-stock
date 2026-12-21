"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, ScanBarcode, Users } from "lucide-react";
import { toast } from "sonner";
import { signOut, useSession } from "@/lib/auth-client";
import {
  canEditStock,
  canManageTeam,
  normalizeRole,
  ROLE_META,
} from "@/lib/roles";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const DESKTOP_LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/scan", label: "Scan", requiresEditor: true },
  { href: "/products", label: "Products" },
  { href: "/history", label: "History" },
  { href: "/team", label: "Team", requiresOwner: true },
] as const;

export function TopHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();

  if (pathname.startsWith("/login")) {
    return null;
  }

  const userRole = session?.user
    ? normalizeRole((session.user as { role?: unknown }).role)
    : null;
  const isEditor = userRole ? canEditStock(userRole) : false;
  const isOwner = userRole ? canManageTeam(userRole) : false;

  const visibleLinks = DESKTOP_LINKS.filter((link) => {
    if ("requiresOwner" in link && link.requiresOwner && !isOwner) return false;
    if ("requiresEditor" in link && link.requiresEditor && !isEditor) return false;
    return true;
  });

  async function handleSignOut() {
    await signOut();
    toast.success("Signed out");
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="group flex items-center gap-2.5 font-semibold tracking-tight"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-slate-700 text-white shadow-sm ring-1 ring-black/5 transition-transform group-hover:scale-105 dark:from-emerald-500 dark:to-teal-600">
            <ScanBarcode className="h-[18px] w-[18px]" />
          </span>
          <div className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-tight">
              ScanStock
            </span>
            <span className="text-[10px] font-medium text-muted-foreground">
              Warehouse Suite
            </span>
          </div>
        </Link>

        {/* Desktop pill nav */}
        <nav
          aria-label="Desktop navigation"
          className="hidden items-center gap-1 rounded-full border border-border/80 bg-muted/60 p-1 lg:flex"
        >
          {visibleLinks.map(({ href, label }) => {
            const isActive =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-medium transition-all",
                  isActive
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {isOwner && (
            <Link
              href="/team"
              aria-label="Team & Roles"
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full border border-border/80 bg-muted/50 text-foreground transition-colors hover:bg-muted lg:hidden",
                pathname.startsWith("/team") && "bg-primary text-primary-foreground"
              )}
            >
              <Users className="h-4 w-4" />
            </Link>
          )}
          {session?.user && userRole && (
            <div className="hidden items-center gap-2 rounded-full border border-border/70 bg-muted/50 py-1 pl-3 pr-1.5 sm:flex">
              <span className="max-w-[140px] truncate text-xs font-medium text-foreground/85">
                {session.user.name || session.user.email}
              </span>
              <Badge
                variant="outline"
                className={cn(
                  "rounded-full px-2 py-0 text-[10px] font-semibold leading-5",
                  ROLE_META[userRole].badgeClass
                )}
              >
                {ROLE_META[userRole].shortLabel}
              </Badge>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleSignOut()}
            className="h-9 gap-1.5 rounded-full px-3 text-xs font-semibold"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
