import { consumerRoute } from "../_lib/server.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Continue existing work only; this endpoint never schedules another snapshot. */
export function GET(request: Request) {
    return consumerRoute(request, false);
}
