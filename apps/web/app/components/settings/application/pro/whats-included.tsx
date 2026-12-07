import {
    IconArrowNarrowRight,
    IconCloudCheck,
    IconHeart,
    IconLock,
} from "@tabler/icons-react";
import { type ReactElement, useId } from "react";

/**
 * Presents the three Stash Pro benefits below the product key disclosure.
 * The illustrations contain sample values and require no service requests.
 */
export const WhatsIncluded = (): ReactElement => (
    <section className="@container mt-16 space-y-5">
        <h2 className="text-2xl! leading-tight font-bold tracking-tight">
            What's included
        </h2>

        <ul className="grid gap-4 @3xl:grid-cols-3 @min-[68rem]:gap-6">
            <FeatureCard
                title="Automatic market data"
                description="Track exchange rates, crypto and metal prices, plus monthly Australian property valuations."
            >
                <MarketPreview />
            </FeatureCard>

            <FeatureCard
                title="Uptime monitoring"
                description="Get notified when your instance goes offline and when it comes back."
            >
                <UptimePreview />
            </FeatureCard>

            <FeatureCard
                title="Encrypted off-site backups"
                description="Restore your data on a new server if your own server fails or you need to migrate."
            >
                <BackupPreview />
            </FeatureCard>
        </ul>

        <p className="text-muted-foreground flex items-center justify-center gap-2 text-sm leading-5 lg:mt-18">
            <IconHeart
                aria-hidden="true"
                stroke={2.5}
                className="size-4 shrink-0 text-rose-600"
            />

            <span>
                Every subscription supports the ongoing development of Stash.
            </span>
        </p>
    </section>
);

type FeatureCardProps = {
    title: string;
    description: string;
    children: ReactElement;
};

/** Keep the sample readings out of the accessibility tree so they cannot be mistaken for instance status. */
const FeatureCard = ({
    title,
    description,
    children,
}: FeatureCardProps): ReactElement => (
    <li className="border-kumo-line bg-card text-card-foreground min-w-0 rounded-xl border p-1">
        <div
            aria-hidden="true"
            className="from-primary/5 via-kumo-elevated to-primary/5 dark:from-primary/10 dark:via-kumo-recessed dark:to-primary/10 @container flex h-32 items-center justify-center rounded-lg bg-linear-to-br lg:h-40"
        >
            {children}
        </div>

        <div className="space-y-1 px-5 pt-3 pb-5">
            <h3 className="text-lg! leading-tight font-bold tracking-tight">
                {title}
            </h3>

            <p className="text-kumo-default/80 text-base leading-5">
                {description}
            </p>
        </div>
    </li>
);

/** Scope the gradient to this chart so multiple instances can share a document. */
const MarketPreview = (): ReactElement => {
    const gradientId = useId();

    return (
        <div className="border-kumo-hairline bg-card text-card-foreground relative h-26 w-full max-w-sm overflow-hidden rounded-lg border tabular-nums shadow-[0_5px_16px_-5px_rgb(15_23_42/0.18)]">
            <div className="absolute top-3 left-3 z-10">
                <p className="flex flex-row items-center gap-0.5 text-xs font-bold">
                    <span className="text-kumo-subtle">USD</span>{" "}
                    <IconArrowNarrowRight
                        stroke={2}
                        className="text-primary-600/80 size-3.5"
                    />{" "}
                    <span className="text-primary-800">AUD</span>
                </p>

                <p className="flex items-center gap-2">
                    <span className="text-xl font-bold tracking-tight">
                        $1.5187
                    </span>

                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800 dark:bg-green-950 dark:text-green-200">
                        +0.55%
                    </span>
                </p>
            </div>

            <svg
                viewBox="0 0 332 68"
                preserveAspectRatio="none"
                className="text-primary absolute inset-x-0 bottom-0 h-16 w-full dark:text-blue-400"
            >
                <title>Example exchange rate</title>

                <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor="currentColor" stopOpacity="0.24" />

                        <stop
                            offset="1"
                            stopColor="currentColor"
                            stopOpacity="0"
                        />
                    </linearGradient>
                </defs>

                <path
                    d="M0 60 L8 58 14 54 19 56 24 53 30 47 36 51 42 53 48 50 54 53 L60 48 65 46 70 48 76 43 80 45 85 41 91 45 97 43 103 35 L110 37 115 35 121 29 127 31 133 37 139 35 145 41 151 38 L157 37 163 38 169 31 174 34 178 29 184 31 190 35 196 32 L202 33 208 38 215 33 222 31 228 32 234 28 241 27 248 21 L253 24 259 22 265 24 270 22 277 27 283 22 289 20 295 14 L301 16 307 13 313 8 318 9 325 5 332 2 V68 H0 Z"
                    fill={`url(#${gradientId})`}
                />

                <path
                    d="M0 60 L8 58 14 54 19 56 24 53 30 47 36 51 42 53 48 50 54 53 L60 48 65 46 70 48 76 43 80 45 85 41 91 45 97 43 103 35 L110 37 115 35 121 29 127 31 133 37 139 35 145 41 151 38 L157 37 163 38 169 31 174 34 178 29 184 31 190 35 196 32 L202 33 208 38 215 33 222 31 228 32 234 28 241 27 248 21 L253 24 259 22 265 24 270 22 277 27 283 22 289 20 295 14 L301 16 307 13 313 8 318 9 325 5 332 2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                />
            </svg>
        </div>
    );
};

const BackupPreview = (): ReactElement => (
    <div className="border-kumo-hairline bg-card text-card-foreground flex w-full max-w-sm flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-5 py-4 shadow-[0_5px_16px_-5px_rgb(15_23_42/0.18)]">
        <span className="text-primary relative grid size-10 shrink-0 place-items-center dark:text-blue-400">
            <IconCloudCheck stroke={2} className="size-full" />
        </span>

        <div className="flex-1 space-y-0.5">
            <p className="text-sm leading-5 font-semibold">Backup complete</p>

            <p className="text-muted-foreground text-xs">Today, 8:42 am</p>
        </div>

        <span className="text-kumo-default/80 flex w-full items-center gap-1 pl-13 text-xs @min-[17rem]:w-auto @min-[17rem]:pl-0">
            <IconLock className="size-4" stroke={1.6} />

            <span>Encrypted</span>
        </span>
    </div>
);

/** Repeat one rounded bar across the preview and mark a single example interruption. */
const UptimePreview = (): ReactElement => {
    const patternId = useId();

    return (
        <div className="border-kumo-hairline bg-card text-card-foreground w-full max-w-sm space-y-4 rounded-lg border px-5 py-4 shadow-[0_5px_16px_-5px_rgb(15_23_42/0.18)]">
            <div className="flex items-center justify-between text-sm font-semibold">
                <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full bg-green-500" />

                    <span>Online</span>
                </span>

                <span className="tabular-nums">99.98%</span>
            </div>

            <svg
                viewBox="0 0 314 24"
                preserveAspectRatio="none"
                className="h-6 w-full"
            >
                <title>Example uptime history</title>

                <defs>
                    <pattern
                        id={patternId}
                        width="11"
                        height="24"
                        patternUnits="userSpaceOnUse"
                    >
                        <rect
                            width="6"
                            height="24"
                            rx="2.5"
                            className="fill-green-500/80"
                        />
                    </pattern>
                </defs>

                <rect width="314" height="24" fill={`url(#${patternId})`} />

                <rect
                    x="209"
                    width="6"
                    height="24"
                    rx="2.5"
                    className="fill-amber-400"
                />
            </svg>
        </div>
    );
};
