"use client";
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import type * as React from "react";

import {
    AlertDialogAction as BaseAlertDialogAction,
    AlertDialogTrigger as BaseAlertDialogTrigger,
} from "./ui/alert-dialog";

export {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogMedia,
    AlertDialogOverlay,
    AlertDialogPortal,
    AlertDialogTitle,
} from "./ui/alert-dialog";

export function AlertDialogTrigger(
    props: React.ComponentProps<typeof BaseAlertDialogTrigger>,
) {
    return <BaseAlertDialogTrigger data-haptic="warning" {...props} />;
}

/** Preserve the former action's close-on-activation behavior. Prevent default to keep it open. */
export function AlertDialogAction({
    onClick,
    ...props
}: React.ComponentProps<typeof BaseAlertDialogAction>) {
    return (
        <AlertDialogPrimitive.Close
            render={<BaseAlertDialogAction {...props} />}
            onClick={(event) => {
                onClick?.(event);
                if (event.defaultPrevented) event.preventBaseUIHandler();
            }}
        />
    );
}
