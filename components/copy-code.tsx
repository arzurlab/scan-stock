"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";

export function CopyCode({ label, value }: { label: string; value: string }) {
  const title = `Copy ${label} ${value}`;
  return (
    <button type="button" title={title} aria-label={title}
      className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-md bg-muted px-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success(`${label} copied`);
        } catch {
          window.prompt(`Copy ${label}`, value);
        }
      }}>
      {label} <code className="min-w-0 truncate text-foreground">{value}</code>
      <Copy className="size-3 shrink-0" aria-hidden />
    </button>
  );
}
