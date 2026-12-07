import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { type SVGProps, useId } from "react";

/** Render a radar sweep with a gradient scoped to this icon instance. */
export const IconRadar = ({
    strokeWidth = 2,
    className,
    ...props
}: {
    strokeWidth?: number;
    className?: string;
} & SVGProps<SVGSVGElement>): JSX.Element => {
    const gradientId = useId();

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            version="1.1"
            viewBox="0 0 24 24"
            aria-hidden={true}
            className={cn("tabler-icon size-4", className)}
            strokeWidth={strokeWidth}
            {...props}
        >
            <defs>
                <linearGradient
                    id={gradientId}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                >
                    <stop offset="0%" stopColor="#6be648" stopOpacity="0.8" />

                    <stop offset="50%" stopColor="#4fa838" stopOpacity="0.6" />

                    <stop offset="100%" stopColor="#4fa838" stopOpacity="0" />
                </linearGradient>
            </defs>

            <circle
                className="fill-none stroke-gray-300/80 dark:stroke-[#284a21]"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                cx="11.9991033"
                cy="11.9999193"
                r="9.0000807"
            />

            <circle
                className="fill-none stroke-gray-300/80 dark:stroke-[#284a21]"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                cx="11.9991033"
                cy="11.9999193"
                r="5.0000808"
            />

            <path
                className="animate-rotate-circle origin-center"
                fill={`url(#${gradientId})`}
                d="M5.284668,19.3798828c-.2749023-.3769531-.2524414-.8935547.0537109-1.2451172l5.90625-6.7910156c.2021484-.2329102.4804688-.34375.7744141-.34375.543457.0102539.980957.4541016.980957,1v9c0,.5526123-.4475708.9996948-.9996948.999939-.0003662,0-.0007324.000061-.0010986.000061-.0007324,0-.0012817-.0001221-.0020142-.0001221.0006104,0,.0012207.0001221.0018311.0001221-2.5747127,0-4.918814-.9840572-6.6915848-2.5896546l-.0227706-.0304626Z"
            />

            <path
                className="animate-rotate-circle origin-center fill-none stroke-green-700 dark:stroke-[#6be648]"
                d="M11.9991033,12l-5.906338,6.7908152"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
            />

            <circle
                className="fill-none stroke-green-700 dark:stroke-[#6be648]"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                cx="11.9991033"
                cy="11.9999193"
                r="1.0008967"
            />
        </svg>
    );
};
