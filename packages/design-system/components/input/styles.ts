import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";

export const inputClassNames = cn(
    "peer relative flex w-full min-w-0 text-black shadow-xs transition-[color,border-color,box-shadow,background-color] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
    "disabled:text-kumo-default/70! border border-gray-300/80 not-disabled:hover:bg-gray-50 disabled:bg-gray-200/50!",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
    "h-[36px] rounded-lg px-3.5 py-1 text-[16px] transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-slate-300 md:text-sm",
    font.inter.className,
);
