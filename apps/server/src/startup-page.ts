import { createHash } from "node:crypto";

const styles = `
:root{color-scheme:light dark;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#263329;background:#f6f7f4}
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px}main{width:100%;max-width:520px;padding:36px;background:#fff;border:1px solid #e0e5de;border-radius:18px}
.brand{font-weight:750;font-size:25px;letter-spacing:-1px;margin:0 0 36px}h1{font-size:24px;letter-spacing:-.6px;margin:0 0 12px}p{line-height:1.6;margin:0;color:#667164}.meter{margin-top:28px}progress{display:block;appearance:none;width:100%;height:8px;border:0;border-radius:8px;overflow:hidden;background:#e6ebe3;color:#4d7558}progress::-webkit-progress-bar{background:#e6ebe3}progress::-webkit-progress-value{background:#4d7558;transition:width .3s}progress::-moz-progress-bar{background:#4d7558}.timing{display:flex;justify-content:space-between;gap:16px;font-size:13px;margin-top:10px}ol{padding:0;list-style:none;margin:28px 0}li{display:flex;gap:12px;align-items:flex-start;padding:10px 0;font-size:14px;color:#778173}.mark{display:grid;place-items:center;border:1.5px solid #b9c3b6;border-radius:50%;width:20px;height:20px;flex-shrink:0;font-size:12px}li[data-status=active],li[data-status=waiting]{color:#263329;font-weight:600}li[data-status=active] .mark{border:5px solid #4d7558}li[data-status=complete] .mark{border-color:#4d7558;background:#4d7558;color:white}li[data-status=waiting] .mark{border-color:#a06a23;color:#a06a23}small{display:block;font-weight:400;margin-top:4px;color:#778173}.note{font-size:13px;border-top:1px solid #e6ebe3;padding-top:20px}#connection{font-size:13px;margin-top:12px;color:#8b5d21}
@media(max-width:480px){body{padding:16px}main{padding:26px}.brand{margin-bottom:28px}.timing{flex-wrap:wrap;gap:4px}}
@media(prefers-color-scheme:dark){:root{color:#e2e9df;background:#131a15}main{background:#1b241d;border-color:#354036}p,li,small{color:#a8b5a5}li[data-status=active],li[data-status=waiting]{color:#e2e9df}.note{border-color:#354036}progress,progress::-webkit-progress-bar{background:#354036}}
@media(prefers-reduced-motion:reduce){progress::-webkit-progress-value{transition:none}}
`;

const script = `
(() => {
    const progress = document.getElementById("progress");
    const estimate = document.getElementById("estimate");
    const elapsed = document.getElementById("elapsed");
    const connection = document.getElementById("connection");
    let stopped = false;
    let timer;
    let controller;
    const duration = seconds => seconds < 60 ? seconds + "s" : Math.ceil(seconds / 60) + " min";
    const poll = async () => {
        controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        try {
            const response = await fetch("/_core/startup/status", {cache:"no-store", signal:controller.signal});
            if (!response.ok) throw new Error("unavailable");
            const state = await response.json();
            if (state.ready && !state.maintenance) { stopped = true; location.reload(); return; }
            progress.value = state.percent;
            elapsed.textContent = duration(state.elapsedSeconds) + " elapsed";
            estimate.textContent = state.maintenance ? "Maintenance in progress" : state.retrySeconds !== null
                ? "Retrying in " + duration(state.retrySeconds)
                : state.estimateSeconds === null ? "Estimating time remaining…" : "About " + duration(state.estimateSeconds) + " remaining";
            for (const task of state.tasks) {
                const row = document.getElementById("task-" + task.id);
                if (!row) continue;
                row.dataset.status = task.status;
                row.querySelector(".mark").textContent = task.status === "complete" ? "✓" : task.status === "waiting" ? "!" : "";
                row.querySelector("small").textContent = task.status === "waiting" ? "Needs attention. Retrying automatically." : task.status === "complete" ? "Done" : task.detail ?? (task.status === "active" ? "In progress" : "Waiting");
            }
            connection.textContent = "";
        } catch {
            connection.textContent = "Connection interrupted. Reconnecting automatically…";
            estimate.textContent = "Waiting for the server";
        } finally {
            clearTimeout(timeout);
            if (!stopped) timer = setTimeout(poll, document.hidden ? 10000 : 1000);
        }
    };
    window.addEventListener("pagehide", () => { stopped = true; clearTimeout(timer); controller?.abort(); });
    poll();
})();
`;

/** Only immutable, bundled scripts/styles may execute on the unauthenticated startup page. */
const integrity = (source: string): string =>
    createHash("sha256").update(source).digest("base64");

export const startupContentSecurityPolicy = `default-src 'none'; script-src 'sha256-${integrity(script)}'; style-src 'sha256-${integrity(styles)}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

export const startupHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stash is starting</title><style>${styles}</style></head><body><main>
<p class="brand">Stash</p><h1>Stash is starting</h1><p>Getting everything ready for you. This page will open automatically when Stash is ready.</p>
<div class="meter"><progress id="progress" value="0" max="100" aria-label="Startup progress"></progress><div class="timing"><span id="estimate">Estimating time remaining…</span><span id="elapsed">0s elapsed</span></div></div>
<ol aria-label="Startup tasks">
${[
    ["connectivity", "Connect to your database"],
    ["recovery", "Check stored files and recovery state"],
    ["migrations", "Check and apply database updates"],
    ["web", "Start the web application"],
]
    .map(
        ([id, label]) =>
            `<li id="task-${id}" data-status="pending"><span class="mark" aria-hidden="true"></span><div>${label}<small>Waiting</small></div></li>`,
    )
    .join("")}
</ol><p class="note">First starts and updates can take a little longer. Time remaining is an estimate based on completed work.</p><p id="connection" role="status"></p><noscript><p>JavaScript is disabled. Refresh this page to check whether Stash is ready.</p></noscript>
</main><script>${script}</script></body></html>`;
