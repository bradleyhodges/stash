"use client";

import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { useSyncExternalStore } from "react";

// The origin remains constant for the lifetime of this page.
const subscribe = () => () => {};
const readOrigin = () => isSecureRecoveryOrigin(location.origin);
const readServerOrigin = () => true;

/** Read the browser's transport eligibility without changing the initial hydration output. */
export const useSecureOrigin = () =>
    useSyncExternalStore(subscribe, readOrigin, readServerOrigin);
