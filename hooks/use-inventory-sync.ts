"use client";

import { useEffect, useRef } from "react";

const CHANNEL_NAME = "scanstock-inventory-sync";

export function broadcastInventoryUpdate() {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ ts: Date.now() });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function useInventorySync(onUpdate: () => void) {
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => subscribeInventorySync(() => onUpdateRef.current()), []);
}

export function subscribeInventorySync(refresh: () => void) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  let connected = false;
  const triggerUpdate = () => {
    // Coalesce the channel and server notifications without delaying a burst indefinitely.
    if (pending !== undefined) return;
    pending = setTimeout(() => {
      pending = undefined;
      refresh();
    }, 120);
  };

  let es: EventSource | undefined;
  if (typeof EventSource !== "undefined") {
    try {
      es = new EventSource("/api/inventory/stream");
      es.addEventListener("inventory", triggerUpdate);
      es.addEventListener("connected", () => {
        // The server takes a fresh baseline on every connection. Catch up on
        // scans between rendering the page and subscribing, or during outages.
        connected = true;
        triggerUpdate();
      });
      es.onerror = () => { connected = false; };
    } catch {
      // The fallback below also covers browsers that block EventSource.
    }
  }

  let channel: BroadcastChannel | undefined;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = triggerUpdate;
    } catch {
      // Cross-tab messages are optional.
    }
  }

  const refreshVisible = () => {
    if (document.visibilityState === "visible") triggerUpdate();
  };
  const fallback = setInterval(() => {
    if (!connected && navigator.onLine !== false) refreshVisible();
  }, 5000);
  document.addEventListener("visibilitychange", refreshVisible);
  window.addEventListener("online", refreshVisible);

  return () => {
    clearInterval(fallback);
    clearTimeout(pending);
    es?.close();
    channel?.close();
    document.removeEventListener("visibilitychange", refreshVisible);
    window.removeEventListener("online", refreshVisible);
  };
}
