import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";

export const inputClassNames = cn(
    "peer relative z-20 flex w-full min-w-0 text-black shadow-xs outline-none transition-[color,border-color,box-shadow,background-color] selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
    "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
    "h-[inherit] rounded-xl border border-slate-300 bg-white transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
    font.inter.className,
);
