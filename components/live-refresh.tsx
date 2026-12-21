"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useInventorySync } from "@/hooks/use-inventory-sync";

export function LiveRefresh() {
  const router = useRouter();
  const [, startTransition] = useTransition();

  useInventorySync(() => {
    startTransition(() => {
      router.refresh();
    });
  });

  return null;
}
