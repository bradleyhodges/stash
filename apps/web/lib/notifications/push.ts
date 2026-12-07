"use client";

const PUSH_WORKER_URL = "/notification-sw.js";
const PUSH_SCOPE = "/push/";
const PUSH_ACTIVATION_TIMEOUT_MS = 15_000;

interface PushRegistration {
    subscription: PushSubscription;
    created: boolean;
}

/**
 * Registers this browser for push notifications after the user grants permission.
 *
 * @param publicKey - The instance's public VAPID key in base64url form.
 *
 * @returns The active subscription and whether it was created by this request.
 *
 * @throws {Error} If push is unavailable, permission is denied or the worker fails to activate.
 */
export const registerPush = async (
    publicKey: string,
): Promise<PushRegistration> => {
    if (!pushSupported())
        throw new Error(
            "This browser needs HTTPS and web push support. On iPhone or iPad, add Stash to your Home Screen first.",
        );
    if ((await Notification.requestPermission()) !== "granted")
        throw new Error(
            "Allow notifications in your browser settings, then try again.",
        );

    // Subscribe only once the dedicated notification worker can receive messages
    const registration = await navigator.serviceWorker.register(
        PUSH_WORKER_URL,
        {
            scope: PUSH_SCOPE,
        },
    );
    if (!registration.active) await waitForActivation(registration);

    // Reuse an existing browser subscription so the server can retain its device identity
    const previous = await registration.pushManager.getSubscription();
    const subscription =
        previous ??
        (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: vapidBytes(publicKey),
        }));

    return { subscription, created: !previous };
};

/** Identifies the current browser using both current and legacy endpoint hashes. */
export const currentPushHashes = async (): Promise<readonly string[]> => {
    const subscription = await readPushSubscription();

    return subscription ? endpointHashes(subscription.endpoint) : [];
};

/**
 * Removes the active browser subscription only when it matches the removed device.
 *
 * @param savedHash - The current or legacy endpoint hash of the removed device.
 */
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

const pushSupported = (): boolean =>
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

/**
 * Waits for a newly installed notification worker to activate within the setup timeout.
 *
 * @param registration - The dedicated notification worker's browser registration.
 *
 * @throws {Error} If the worker becomes redundant, goes missing or does not activate in time.
 */
const waitForActivation = (
    registration: ServiceWorkerRegistration,
): Promise<void> =>
    new Promise<void>((resolve, reject) => {
        const worker = registration.installing ?? registration.waiting;
        if (!worker) {
            reject(
                new Error(
                    "Notification worker did not start. Reload and try again.",
                ),
            );

            return;
        }

        const cleanup = (): void => {
            clearTimeout(timer);
            worker.removeEventListener("statechange", change);
        };

        const change = (): void => {
            if (worker.state === "activated") {
                cleanup();
                resolve();
            } else if (worker.state === "redundant") {
                cleanup();
                reject(new Error("Notification worker could not activate."));
            }
        };

        const timer = setTimeout(() => {
            cleanup();
            reject(
                new Error("Notification setup timed out. Please try again."),
            );
        }, PUSH_ACTIVATION_TIMEOUT_MS);

        // Check immediately in case activation completed before the listener was attached
        worker.addEventListener("statechange", change);
        change();
    });

const vapidBytes = (value: string): Uint8Array<ArrayBuffer> => {
    const bytes = atob(
        value.replaceAll("-", "+").replaceAll("_", "/") +
            "=".repeat((4 - (value.length % 4)) % 4),
    );

    return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
};

/** Read the browser's subscription without registering a worker or prompting. */
const readPushSubscription = async (): Promise<PushSubscription | null> => {
    if (!pushSupported()) return null;
    const registration =
        await navigator.serviceWorker.getRegistration(PUSH_SCOPE);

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
