import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { subscribeInventoryChanges } from "@/lib/inventory-events";

async function getDbFingerprint(): Promise<string> {
  const [latestTx, prodAgg, categories] = await Promise.all([
    prisma.stockTransaction.findFirst({
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
    prisma.product.aggregate({
      _max: { updatedAt: true },
      _count: true,
    }),
    prisma.category.aggregate({ _max: { updatedAt: true }, _count: true }),
  ]);
  const maxUpdated = prodAgg._max.updatedAt?.getTime() ?? 0;
  return [latestTx?.id ?? "none", prodAgg._count, maxUpdated,
    categories._count, categories._max.updatedAt?.getTime() ?? 0].join(":");
}

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const encoder = new TextEncoder();
  let lastFingerprint = await getDbFingerprint().catch(() => "");

  let cleanup: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const sendUpdate = (ts: number) => {
        send(`event: inventory\ndata: ${JSON.stringify({ ts })}\n\n`);
      };

      const unsubscribe = subscribeInventoryChanges((event) => {
        sendUpdate(event.ts);
      });

      // Fallback DB fingerprint check for multi-instance / serverless environments
      let checking = false;
      const dbTimer = setInterval(async () => {
        if (closed || checking) return;
        checking = true;
        try {
          const nextFingerprint = await getDbFingerprint();
          if (nextFingerprint && nextFingerprint !== lastFingerprint) {
            lastFingerprint = nextFingerprint;
            sendUpdate(Date.now());
          }
        } catch {
          // Ignore transient DB check errors
        } finally {
          checking = false;
        }
      }, 4000);

      const pingTimer = setInterval(() => {
        send(`: ping\n\n`);
      }, 20000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        request.signal.removeEventListener("abort", cleanup);
        unsubscribe();
        clearInterval(dbTimer);
        clearInterval(pingTimer);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      if (request.signal.aborted) return cleanup();
      request.signal.addEventListener("abort", cleanup, { once: true });
      send(`event: connected\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
    },
    cancel() {
      cleanup();
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
