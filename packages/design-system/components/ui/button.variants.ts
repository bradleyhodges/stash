import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-semibold! whitespace-nowrap transition-all! outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 motion-safe:active:scale-[0.98] dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    {
        variants: {
            variant: {
                default:
                    "bg-link-primary hover:bg-link-primary/90 hover:shadow-link-primary/20 text-white shadow-lg shadow-transparent",
                destructive:
                    "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
                outline:
                    "border bg-transparent shadow-xs hover:bg-secondary hover:text-black dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
                secondary:
                    "bg-background text-secondary-foreground hover:bg-secondary/80",
                tertiary:
                    "border border-kumo-hairline bg-white text-slate-900 shadow-xs hover:bg-gray-100",
                ghost: "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
                link: "text-primary underline-offset-4 hover:underline",
                shy: "border border-gray-200 bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
            },
            size: {
                default: "h-9 px-4 py-2 has-[>svg]:px-3",
                xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
                sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
                lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
                xl: "h-11 rounded-md px-6 has-[>svg]:px-5",
                icon: "size-9",
                "icon-xs":
                    "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
                "icon-sm": "size-8",
                "icon-lg": "size-10",
                naked: "",
            },
        },
        defaultVariants: {
            variant: "default",
            size: "default",
        },
    },
);

type ButtonVariantProps = VariantProps<typeof buttonVariants>;

export { type ButtonVariantProps, buttonVariants };
