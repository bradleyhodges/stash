/* No financial values are stored on the device. Payloads contain a generic alert and a local route. */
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
    const allowed = [
        "/dashboard",
        "/bills",
        "/transactions",
        "/settings/notifications",
    ];
    const path = allowed.includes(data.path)
        ? data.path
        : "/settings/notifications";
    event.waitUntil(
        self.registration.showNotification(
            typeof data.title === "string" ? data.title.slice(0, 60) : "Stash",
            {
                body:
                    typeof data.body === "string"
                        ? data.body.slice(0, 200)
                        : "There is an update waiting in Stash.",
                tag: typeof data.tag === "string" ? data.tag : "stash-update",
                data: { path },
            },
        ),
    );
});
self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const allowed = [
        "/dashboard",
        "/bills",
        "/transactions",
        "/settings/notifications",
    ];
    const path = allowed.includes(event.notification.data?.path)
        ? event.notification.data.path
        : "/settings/notifications";
    event.waitUntil(
        self.clients.openWindow(new URL(path, self.location.origin).href),
    );
});
