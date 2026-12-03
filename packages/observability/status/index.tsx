import "server-only";

import { z } from "zod/v4";

import { keys } from "../keys";

const apiKey = keys().BETTERSTACK_API_KEY;
const url = keys().BETTERSTACK_URL;
const monitorEndpoint = "https://incidents.betterstack.com/api/v2/monitors";
const pageSize = 250;
const monitorPage = z.object({
    data: z
        .array(
            z.object({
                attributes: z.object({
                    status: z.enum([
                        "down",
                        "maintenance",
                        "paused",
                        "pending",
                        "up",
                        "validating",
                    ]),
                }),
            }),
        )
        .min(1)
        .max(pageSize),
    pagination: z.object({ next: z.url().nullable() }),
});

/** Calculate monitor health from a complete, nonempty response. */
export const monitorHealth = async (
    token: string,
    request: typeof fetch = fetch,
): Promise<"normal" | "partial" | "degraded"> => {
    const signal = AbortSignal.timeout(5000);
    let monitors = 0;
    let up = 0;

    for (let page = 1; page <= 20; page++) {
        // Build each page URL locally to keep the bearer credential on the API host.
        const endpoint = new URL(monitorEndpoint);
        endpoint.searchParams.set("page", String(page));
        endpoint.searchParams.set("per_page", String(pageSize));

        const response = await request(endpoint, {
            headers: { Authorization: `Bearer ${token}` },
            redirect: "error",
            signal,
        });
        if (!response.ok) throw new Error("Failed to fetch status");

        const { data, pagination } = monitorPage.parse(await response.json());
        monitors += data.length;
        up += data.filter(
            (monitor) => monitor.attributes.status === "up",
        ).length;

        if (pagination.next === null)
            return up === 0
                ? "degraded"
                : up === monitors
                  ? "normal"
                  : "partial";
        if (
            new URL(pagination.next).searchParams.get("page") !==
            String(page + 1)
        )
            throw new Error("Monitor pagination returned an unexpected page");
    }

    throw new Error("Monitor pagination did not finish");
};

/** Render aggregate monitor health with a link to the public status page. */
export const Status = async () => {
    if (!apiKey || !url) {
        return null;
    }

    let statusColor = "bg-kumo-muted-foreground";
    let statusLabel = "Unable to fetch status";

    try {
        const status = await monitorHealth(apiKey);
        if (status === "degraded") {
            statusColor = "bg-destructive";
            statusLabel = "Degraded performance";
        } else if (status === "partial") {
            statusColor = "bg-warning";
            statusLabel = "Partial outage";
        } else {
            statusColor = "bg-success";
            statusLabel = "All systems normal";
        }
    } catch {
        statusColor = "bg-kumo-muted-foreground";
        statusLabel = "Unable to fetch status";
    }

    return (
        <a
            className="flex items-center gap-3 font-medium text-sm"
            target="_blank"
            rel="noreferrer"
            href={url}
        >
            <span className="relative flex h-2 w-2">
                <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusColor}`}
                />
                <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${statusColor}`}
                />
            </span>
            <span className="text-muted-foreground">{statusLabel}</span>
        </a>
    );
};
