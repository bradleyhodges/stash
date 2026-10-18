"use client";

import { Toast as ToastPrimitive } from "@base-ui/react/toast";

/** Shared manager ownership keeps imperative toasts stable across provider refreshes. */
export const createToastManager = ToastPrimitive.createToastManager;
export const toast = createToastManager();
export const toastManager = toast;
export const anchoredToastManager = createToastManager();
