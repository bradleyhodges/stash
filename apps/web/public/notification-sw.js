/* Keep previews fixed, including for messages queued by older Stash releases. */
const previews = {
    "/dashboard": "Your monthly wealth and spending review is ready.",
    "/bills": "You have planned payments coming up. Open Bills for details.",
    "/budget": "You have planned payments coming up. Open Budget for details.",
    "/transactions":
        "Open Stash to review new purchases above your chosen amount.",
    "/income?section=rental": "Open Stash to review scheduled rent payments.",
    "/settings/application#pro": "Open Stash to review your Pro connection.",
    "/settings/notifications": "This is a test notification from Stash.",
};
const defaultDestination = "/settings/notifications";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
    event.waitUntil(self.clients.claim()),
);
self.addEventListener("push", (event) => {
    let data = {};
    try {
        data = event.data?.json() ?? {};
    } catch {
        /* Use the safe fallback for malformed payloads. */
    }
    const path = Object.hasOwn(previews, data.path)
        ? data.path
        : defaultDestination;
    event.waitUntil(
        self.registration.showNotification(
            typeof data.title === "string" ? data.title.slice(0, 60) : "Stash",
            {
                body:
                    path === data.path
                        ? previews[path]
                        : "There is an update waiting in Stash.",
                tag: typeof data.tag === "string" ? data.tag : "stash-update",
                data: { path },
            },
        ),
    );
});
self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const path = Object.hasOwn(previews, event.notification.data?.path)
        ? event.notification.data.path
        : defaultDestination;
    // A query parameter preserves the Pro tab through the sign-in redirect.
    const destination =
        path === "/settings/application#pro"
            ? "/settings/application?tab=pro"
            : path;
    event.waitUntil(
        self.clients.openWindow(
            new URL(destination, self.location.origin).href,
        ),
    );
});
