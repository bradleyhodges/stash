import { isDeferredLaunchPath } from "./deferred-launch-path";

export interface DeferredLaunchProxyRewrite {
    pathname: "/not-found";
    status: 404;
}

export const resolveDeferredLaunchProxyRewrite = (
    pathname: string,
): DeferredLaunchProxyRewrite | null =>
    // Deferred launch surfaces should look absent to users and crawlers, not
    // like gated, unfinished, or permission-denied application areas.
    isDeferredLaunchPath(pathname)
        ? {
              pathname: "/not-found",
              status: 404,
          }
        : null;
