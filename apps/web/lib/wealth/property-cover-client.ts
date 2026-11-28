"use client";
import { useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";

export function usePropertyCover() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (id: string, photo: File | null) => {
        if (!csrfToken) throw new Error("Reload the page and try again.");
        const response = await fetch(
            `/api/properties/${encodeURIComponent(id)}/cover`,
            {
                method: photo ? "PUT" : "DELETE",
                cache: "no-store",
                headers: {
                    "x-portal-csrf-token": csrfToken,
                    ...(photo ? { "Content-Type": photo.type } : {}),
                },
                body: photo,
                signal: AbortSignal.timeout(60_000),
            },
        );
        if (!response.ok) {
            const result = await response.json().catch(() => null);
            throw new Error(
                typeof result?.error === "string"
                    ? result.error
                    : "Unable to save the cover photo. Please try again.",
            );
        }
        await cache.invalidateQueries({ queryKey: ["wealth"] });
    };
}
