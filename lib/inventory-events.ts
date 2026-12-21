export interface InventoryChangeEvent {
  ts: number;
}

type Listener = (event: InventoryChangeEvent) => void;

const globalForEvents = globalThis as unknown as {
  __inventoryListeners?: Set<Listener>;
};

function getListeners(): Set<Listener> {
  if (!globalForEvents.__inventoryListeners) {
    globalForEvents.__inventoryListeners = new Set();
  }
  return globalForEvents.__inventoryListeners;
}

export function emitInventoryChange() {
  const event: InventoryChangeEvent = { ts: Date.now() };
  for (const listener of getListeners()) {
    try {
      listener(event);
    } catch {
      // Ignore individual listener errors
    }
  }
}

export function subscribeInventoryChanges(listener: Listener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
