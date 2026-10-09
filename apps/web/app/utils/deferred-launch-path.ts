// Patient records are deliberately outside the August launch scope. Keep these
// paths absent from the route tree and let the proxy return a hard 404.
const DEFERRED_LAUNCH_PATHS = ["/patient-record"];

export const isDeferredLaunchPath = (pathname: string) =>
    DEFERRED_LAUNCH_PATHS.some(
        (path) => pathname === path || pathname.startsWith(`${path}/`),
    );
