"use client";

import StashLogoColour from "@repo/design-system/branding/stash/logo@colour.svg";
import StashLogoWhite from "@repo/design-system/branding/stash/logo@white.svg";
import { cn } from "@repo/design-system/lib/utils";
import { m } from "framer-motion";
import Image from "next/image";

import { LazyPresence } from "@/app/components/lazy-presence";

const MotionImage = m.create(Image);

export const StashLogo = ({ className }: { className?: string }) => {
    return (
        <LazyPresence>
            <MotionImage
                src={StashLogoWhite}
                alt="Stash"
                width={100}
                height={100}
                className={cn(
                    "mb-4 h-12 w-auto drop-shadow-lg drop-shadow-slate-950/20",
                    className,
                )}
                initial={{ opacity: 0, filter: "blur(10px) scale(0.9)" }}
                animate={{ opacity: 1, filter: "blur(0px) scale(1)" }}
                exit={{ opacity: 0, filter: "blur(10px) scale(0.9)" }}
                transition={{ duration: 0.4, ease: "easeInOut", delay: 0.2 }}
            />
        </LazyPresence>
    );
};

export const StashLogoMobile = ({ className }: { className?: string }) => {
    return (
        <LazyPresence>
            <MotionImage
                src={StashLogoColour}
                alt="Stash"
                width={100}
                height={100}
                className={cn("h-6 w-auto md:h-8", className)}
                initial={{ opacity: 0, filter: "blur(10px) scale(0.9)" }}
                animate={{ opacity: 1, filter: "blur(0px) scale(1)" }}
                exit={{ opacity: 0, filter: "blur(10px) scale(0.9)" }}
                transition={{ duration: 0.4, ease: "easeInOut", delay: 0.2 }}
            />
        </LazyPresence>
    );
};
