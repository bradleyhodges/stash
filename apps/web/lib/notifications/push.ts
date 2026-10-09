"use client";

function vapidBytes(value: string): Uint8Array<ArrayBuffer> {
    const bytes = atob(
        value.replaceAll("-", "+").replaceAll("_", "/") +
            "=".repeat((4 - (value.length % 4)) % 4),
    );
    return Uint8Array.from(bytes, (c) => c.charCodeAt(0));
}
export function pushSupported() {
    return (
        typeof window !== "undefined" &&
        window.isSecureContext &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
    );
}
export async function registerPush(publicKey: string) {
    if (!pushSupported())
        throw new Error(
            "This browser needs HTTPS and web push support. On iPhone or iPad, add Stash to your Home Screen first.",
        );
    if ((await Notification.requestPermission()) !== "granted")
        throw new Error(
            "Allow notifications in your browser settings, then try again.",
        );
    const registration = await navigator.serviceWorker.register(
        "/notification-sw.js",
        { scope: "/push/" },
    );
    if (!registration.active)
        await new Promise<void>((resolve, reject) => {
            const worker = registration.installing ?? registration.waiting;
            if (!worker) {
                reject(
                    new Error(
                        "Notification worker did not start. Reload and try again.",
                    ),
                );
                return;
            }
            const cleanup = () => {
                clearTimeout(timer);
                worker.removeEventListener("statechange", change);
            };
            const change = () => {
                if (worker.state === "activated") {
                    cleanup();
                    resolve();
                } else if (worker.state === "redundant") {
                    cleanup();
                    reject(
                        new Error("Notification worker could not activate."),
                    );
                }
            };
            const timer = setTimeout(() => {
                cleanup();
                reject(
                    new Error(
                        "Notification setup timed out. Please try again.",
                    ),
                );
            }, 15000);
            worker.addEventListener("statechange", change);
            change();
        });
    const previous = await registration.pushManager.getSubscription();
    const subscription =
        previous ??
        (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: vapidBytes(publicKey),
        }));
    return { subscription, created: !previous };
}
export async function currentPushHash() {
    if (!pushSupported()) return null;
    const registration =
        await navigator.serviceWorker.getRegistration("/push/");
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return null;
    const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(subscription.endpoint),
    );
    return Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
    ).join("");
}
export async function unsubscribeCurrentPush() {
    const registration =
        await navigator.serviceWorker.getRegistration("/push/");
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
}
