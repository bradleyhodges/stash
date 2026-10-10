"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";

export * from "./ui/dialog";

/** Connect a trigger outside the dialog tree, such as an item in a closing menu. */
export const createDialogHandle = DialogPrimitive.createHandle;
