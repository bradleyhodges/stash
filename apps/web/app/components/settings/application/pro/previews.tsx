import { IconCloudCheck, IconLock } from "@tabler/icons-react";
import { type ReactElement, useId } from "react";

const PREVIEW =
    "w-full max-w-sm rounded-lg border border-kumo-hairline bg-card text-card-foreground shadow-sm";

const TREND =
    "M0 48 L11 44 18 46 27 37 38 39 47 34 56 40 66 35 77 36 86 30 94 33 105 26 114 27 124 20 135 25 144 24 155 30 166 27 174 28 184 22 196 24 204 20 214 23 224 17 236 19 246 12 254 13 262 7 273 9 284 4 300 2";

/** Scope the decorative gradient to this preview when several settings views share a document. */
export const MarketPreview = (): ReactElement => {
    const gradient = useId();

    return (
        <div className={`${PREVIEW} overflow-hidden`}>
            <div className="px-4 pt-2">
                <p className="text-xs font-medium">AUD / USD</p>

                <p className="flex items-center gap-2 text-xl font-semibold tabular-nums">
                    <span>0.6524</span>

                    <span className="rounded-full bg-green-50 px-1.5 text-xs text-green-800 dark:bg-green-950 dark:text-green-200">
                        +0.8%
                    </span>
                </p>
            </div>

            <svg
                viewBox="0 0 300 56"
                preserveAspectRatio="none"
                className="text-primary h-12 w-full dark:text-blue-400"
                aria-hidden="true"
            >
                <title>Example exchange rate</title>

                <defs>
                    <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor="currentColor" stopOpacity="0.22" />

                        <stop
                            offset="1"
                            stopColor="currentColor"
                            stopOpacity="0"
                        />
                    </linearGradient>
                </defs>

                <path d={`${TREND} V56 H0 Z`} fill={`url(#${gradient})`} />

                <path
                    d={TREND}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                />
            </svg>
        </div>
    );
};

export const BackupPreview = (): ReactElement => (
    <div className={`${PREVIEW} flex flex-wrap items-center gap-2 p-3`}>
        <IconCloudCheck className="text-primary size-7 dark:text-blue-300" />

        <div className="flex-1">
            <p className="text-sm font-semibold">Backup complete</p>

            <p className="text-muted-foreground mt-1 text-xs">Today, 8:42 am</p>
        </div>

        <span className="text-muted-foreground hidden items-center gap-1 text-xs @min-[15rem]:flex">
            <IconLock className="size-4" />

            <span>Encrypted</span>
        </span>
    </div>
);

export const UptimePreview = (): ReactElement => (
    <div className={`${PREVIEW} space-y-4 p-4`}>
        <div className="flex items-center justify-between text-sm font-semibold">
            <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-green-600" />

                <span>Online</span>
            </span>

            <span>99.98%</span>
        </div>

        <svg
            viewBox="0 0 300 20"
            preserveAspectRatio="none"
            className="h-5 w-full"
            aria-hidden="true"
        >
            <title>Example uptime history</title>

            <path
                d="M0 10 H300"
                strokeDasharray="5 5"
                strokeWidth="20"
                className="stroke-green-500"
            />

            <path
                d="M190 10 h5"
                strokeWidth="20"
                className="stroke-amber-500"
            />
        </svg>
    </div>
);
