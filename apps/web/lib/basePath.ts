"use client";

function resolveBasePath(): string {
    // Client modules are also evaluated during Next.js server rendering.
    if (typeof document === "undefined") return "";
    const baseEl = document.querySelector<HTMLBaseElement>("base[href]");
    if (baseEl) {
        return new URL(baseEl.href).pathname.replace(/\/+$/, "");
    }

    return "";
}

/** e.g. "/stash" or "" */
export const BASE_PATH = resolveBasePath();

/** e.g. "/stash/" or "/" */
export const BASE_URL = BASE_PATH ? `${BASE_PATH}/` : "/";
