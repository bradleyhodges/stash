import { consumerRoute } from "./_lib/server.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Start (or resume) the hourly snapshot, then process a bounded batch. */
export function GET(request: Request) {
    return consumerRoute(request, true);
}
