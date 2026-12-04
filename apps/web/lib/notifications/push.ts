"use client";

function vapidBytes(value: string): Uint8Array<ArrayBuffer> {
    const bytes = atob(
        value.replaceAll("-", "+").replaceAll("_", "/") +
            "=".repeat((4 - (value.length % 4)) % 4),
    );

    return Uint8Array.from(bytes, (c) => c.charCodeAt(0));
}
function pushSupported() {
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
/** Read the browser's subscription without registering a worker or prompting. */
const readPushSubscription = async (): Promise<PushSubscription | null> => {
    if (!pushSupported()) return null;
    const registration =
        await navigator.serviceWorker.getRegistration("/push/");

    return (await registration?.pushManager.getSubscription()) ?? null;
};

/** Recognize current and previously saved registrations for the same endpoint. */
const endpointHashes = async (endpoint: string): Promise<readonly string[]> => {
    const bytes = new TextEncoder().encode(endpoint);
    const digests = await Promise.all([
        crypto.subtle.digest("SHA-512", bytes),
        crypto.subtle.digest("SHA-256", bytes),
    ]);

    return digests.map((digest) =>
        Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, "0"),
        ).join(""),
    );
};

/** Identify the current browser in Stash's registered device list. */
export const currentPushHashes = async (): Promise<readonly string[]> => {
    const subscription = await readPushSubscription();

    return subscription ? endpointHashes(subscription.endpoint) : [];
};

/** Remove only the browser subscription matching the device Stash just removed. */
export const unsubscribeCurrentPush = async (
    savedHash: string,
): Promise<void> => {
    const subscription = await readPushSubscription();
    if (
        subscription &&
        (await endpointHashes(subscription.endpoint)).includes(savedHash)
    )
        await subscription.unsubscribe();
};
