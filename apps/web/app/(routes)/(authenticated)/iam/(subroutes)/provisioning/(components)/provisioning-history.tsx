"use client";

import { sfChevronRight } from "@bradleyhodges/sfsymbols";
import SFIcon from "@bradleyhodges/sfsymbols-react";
import { Chip } from "@heroui/react";
import {
    Button,
    LinkButton,
} from "@repo/design-system/components/kumo/components/button";
import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { SkeletonLine } from "@repo/design-system/components/kumo/components/loader";
import { Table } from "@repo/design-system/components/kumo/components/table";
import { Spinner } from "@repo/design-system/components/animated-spinner";
import { Timestamp } from "@repo/design-system/components/time/timestamp";
import { parseTemporal } from "@repo/design-system/lib/time/parse";
import { cn } from "cnfast";
import type { LucideIcon } from "lucide-react";
import {
    CheckIcon,
    CircleDashedIcon,
    CircleDotDashedIcon,
    CircleXIcon,
    ClipboardClockIcon,
    RefreshCwIcon,
    SearchAlertIcon,
    SearchCheckIcon,
    TriangleAlertIcon,
} from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import ReactCountryFlag from "react-country-flag";
import { routes } from "@/app/conf/routes";

// import { useApi } from "@/app/hooks/useApi";

const EVENT_TABLE_SKELETON_ROW_IDS = ["a", "b", "c", "d", "e"] as const;

export const ProvisioningHistoryTable = () => {
    // const { data, isPending, error, refetch } = useApi<Event[]>("/events");
    const isPending = false;
    const refetch = () => {
        console.log("refetch");
    };
    const data = {
        data: [
            {
                ID: 13264,
                EmployeeCode: "18869",
                Status: 0,
                DisplayName: "Mary Mahfoud",
                JobTitle: "Customer Relationship Manager",
                StartDate: "2026-06-19",
                CountryCode: "AU",
            },
            {
                ID: 13243,
                EmployeeCode: "18857",
                Status: 1,
                DisplayName: "Mia-Rose Brien",
                JobTitle: "Customer Relationship Manager",
                StartDate: "2026-06-19",
                CountryCode: "AU",
            },
            {
                ID: 13271,
                EmployeeCode: "18871",
                Status: 2,
                DisplayName: "Tom Ewing",
                JobTitle: "Senior Business Systems Manager",
                StartDate: "2026-07-01",
                CountryCode: "AU",
            },
            {
                ID: 13264,
                EmployeeCode: "18869",
                Status: 3,
                DisplayName: "Mary Mahfoud",
                JobTitle: "Customer Relationship Manager",
                StartDate: "2026-06-19",
                CountryCode: "AU",
            },
            {
                ID: 13213,
                EmployeeCode: "18857",
                Status: 4,
                DisplayName: "Mia-Rose Brien",
                JobTitle: "Customer Relationship Manager",
                StartDate: "2026-06-19",
                CountryCode: "AU",
            },
            {
                ID: 13371,
                EmployeeCode: "18871",
                Status: 9,
                DisplayName: "Tom Ewing",
                JobTitle: "Senior Business Systems Manager",
                StartDate: "2026-07-01",
                CountryCode: "AU",
            },
            {
                ID: 13221,
                EmployeeCode: "18871",
                Status: 96,
                DisplayName: "Jane Doe",
                JobTitle: "Senior Business Systems Manager",
                StartDate: "2026-07-01",
                CountryCode: "AU",
            },
            {
                ID: 14271,
                EmployeeCode: "18871",
                Status: 99,
                DisplayName: "John Doe",
                JobTitle: "Senior Business Systems Manager",
                StartDate: "2026-07-01",
                CountryCode: "US",
            },
        ],
        meta: {
            success: true,
            total: 3,
            page: 1,
            limit: 10,
            totalPages: 1,
        },
    };
    const queue = data?.data?.sort(
        (a, b) =>
            (parseTemporal(a.StartDate)?.epochMs ?? 0) -
            (parseTemporal(b.StartDate)?.epochMs ?? 0),
    );
    const error = null;

    const columnCount = 7;
    const isLoading = isPending && !data;
    const hasError = Boolean(error) || data?.meta?.success === false;
    const hasRows = Boolean(queue?.length);

    return (
        <LayerCard className="mt-8">
            <LayerCard.Secondary
                icon={ClipboardClockIcon}
                iconClassName="mt-0.5"
            >
                Provisioning History
            </LayerCard.Secondary>

            <LayerCard.Primary className="p-0!" aria-busy={isLoading}>
                <div className="overflow-x-auto">
                    <Table className="min-w-170 text-sm">
                        <Table.Header
                            className="sticky top-0 z-10 border-kumo-line border-b bg-white backdrop-blur-xs"
                            variant="compact"
                        >
                            <Table.Row>
                                <Table.Head className="w-14">
                                    <span className="sr-only">
                                        Country Flag
                                    </span>
                                </Table.Head>
                                <Table.Head>Employee ID</Table.Head>
                                <Table.Head>Employee Name</Table.Head>
                                <Table.Head>Status in Queue</Table.Head>
                                <Table.Head>Job Title</Table.Head>
                                <Table.Head>Start Date</Table.Head>
                                <Table.Head className="w-14 text-right">
                                    <span className="sr-only">Actions</span>
                                </Table.Head>
                            </Table.Row>
                        </Table.Header>

                        <Table.Body aria-live="polite">
                            {isLoading &&
                                EVENT_TABLE_SKELETON_ROW_IDS.map((rowId) => (
                                    <Table.Row key={`event-skeleton-${rowId}`}>
                                        <Table.Cell className="w-5">
                                            <div className="flex justify-start">
                                                <SkeletonLine
                                                    blockHeight={24}
                                                    className="w-5 rounded-sm"
                                                    maxWidth={100}
                                                    minWidth={100}
                                                />
                                            </div>
                                        </Table.Cell>
                                        <SkeletonCell width="w-28" />
                                        <SkeletonCell width="w-16" />
                                        <SkeletonCell width="w-20" />
                                        <SkeletonCell width="w-20" />
                                        <SkeletonCell width="w-24" />
                                        <Table.Cell className="w-14">
                                            <div className="flex justify-end">
                                                <SkeletonLine
                                                    blockHeight={24}
                                                    className="w-6 rounded-md"
                                                    maxWidth={100}
                                                    minWidth={100}
                                                />
                                            </div>
                                        </Table.Cell>
                                    </Table.Row>
                                ))}

                            {!isLoading && hasError && (
                                <Table.Row>
                                    <Table.Cell
                                        colSpan={columnCount}
                                        className="py-8"
                                    >
                                        <div className="flex flex-col items-center justify-center gap-3 text-center">
                                            <div className="inline-flex items-center gap-2 font-medium text-kumo-default text-sm">
                                                <TriangleAlertIcon
                                                    className="size-4 text-kumo-warning"
                                                    aria-hidden="true"
                                                />
                                                Couldn&apos;t load the
                                                Provisioning Queue right now.
                                            </div>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                icon={
                                                    <RefreshCwIcon
                                                        className="size-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                                onClick={() => void refetch()}
                                            >
                                                Try again
                                            </Button>
                                        </div>
                                    </Table.Cell>
                                </Table.Row>
                            )}

                            {!isLoading && !hasError && !hasRows && (
                                <Table.Row>
                                    <Table.Cell
                                        colSpan={columnCount}
                                        className="py-8 text-center text-kumo-subtle text-sm"
                                    >
                                        There are no users in the provisioning
                                        queue right now.
                                    </Table.Cell>
                                </Table.Row>
                            )}

                            {!isLoading &&
                                !hasError &&
                                queue?.map((item) => {
                                    const href =
                                        routes.users.children?.manageUser?.path.replace(
                                            ":id",
                                            item.ID.toString(),
                                        ) ?? "";

                                    return (
                                        <Table.Row
                                            key={item.ID}
                                            className="group/row"
                                        >
                                            <LinkedCell
                                                className="w-5!"
                                                linkClassName="w-5! h-auto"
                                                href={href}
                                            >
                                                <div className="pointer-events-none flex w-5 justify-start">
                                                    <ReactCountryFlag
                                                        countryCode={item.CountryCode?.toLowerCase()}
                                                        svg
                                                        className="h-auto w-5 shrink-0 rounded-sm"
                                                        style={{
                                                            width: undefined,
                                                            height: undefined,
                                                        }}
                                                    />
                                                </div>
                                            </LinkedCell>
                                            <LinkedCell
                                                className="font-medium"
                                                href={href}
                                            >
                                                {item.EmployeeCode}
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                {item.DisplayName}
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                <StatusChip
                                                    status={item.Status}
                                                />
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                {item.JobTitle}
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                <Timestamp
                                                    value={item.StartDate}
                                                    preset="calendar"
                                                    fallback="Not set"
                                                />
                                            </LinkedCell>
                                            <Table.Cell className="w-14 py-0! text-right">
                                                <div className="relative -my-2 flex justify-end">
                                                    <LinkButton
                                                        href={href}
                                                        aria-label={`View employee record for ${item.DisplayName}`}
                                                        className="transition-colors group-hover/row:bg-kumo-tint"
                                                        shape="square"
                                                        size="sm"
                                                        variant="ghost"
                                                    >
                                                        <SFIcon
                                                            icon={
                                                                sfChevronRight
                                                            }
                                                            className="size-2 text-kumo-subtle"
                                                            weight={2}
                                                        />
                                                    </LinkButton>
                                                </div>
                                            </Table.Cell>
                                        </Table.Row>
                                    );
                                })}
                        </Table.Body>
                    </Table>
                </div>
            </LayerCard.Primary>
        </LayerCard>
    );
};

type ChipProps = ComponentProps<typeof Chip>;

const StatusChip = ({ status }: { status: number }) => {
    let color: ChipProps["color"],
        variant: ChipProps["variant"],
        Icon: LucideIcon | "spinner",
        label: string,
        className: string;
    className = "";

    if (status === 0) {
        color = "default";
        variant = "soft";
        Icon = CircleDashedIcon;
        label = "Waiting for data";
        className = "[&_svg]:text-gray-500 text-gray-700";
    } else if (status === 1) {
        color = "accent";
        variant = "soft";
        Icon = CircleDotDashedIcon;
        label = "Queued for processing";
        className = "[&_svg]:animate-spin-slow";
    } else if (status === 2) {
        color = "accent";
        variant = "soft";
        Icon = "spinner";
        label = "Provisioning in progress";
        className = "[&_svg]:mr-0.5 [&_svg]:text-blue-600/60";
    } else if (status === 3) {
        color = "accent";
        variant = "soft";
        Icon = SearchCheckIcon;
        label = "Waiting for verification";
    } else if (status === 4) {
        color = "success";
        variant = "soft";
        Icon = "spinner";
        label = "Finishing up";
        className = "[&_svg]:mr-0.5 [&_svg]:text-green-600/60";
    } else if (status === 9) {
        color = "success";
        variant = "primary";
        Icon = CheckIcon;
        label = "Completed";
        className = "text-white bg-green-600 [&_svg]:stroke-3 font-semibold";
    } else if (status === 96) {
        color = "warning";
        variant = "soft";
        Icon = SearchAlertIcon;
        label = "Issue with template";
        className =
            "[&_svg]:mr-0.5 [&_svg]:text-orange-700/60 font-semibold text-orange-700 [&_svg]:stroke-3";
    } else if (status === 99) {
        color = "danger";
        variant = "soft";
        Icon = CircleXIcon;
        label = "Failed or obstructed";
        className =
            "[&_svg]:mr-0.5 [&_svg]:text-red-700/60 font-semibold text-red-700 [&_svg]:stroke-3";
    } else {
        return null;
    }

    const IconComponent =
        Icon === "spinner" ? (
            <Spinner className="size-3.5" />
        ) : (
            <Icon className="size-3.5" />
        );

    return (
        <Chip
            color={color}
            size="md"
            variant={variant}
            className={cn(className, "-my-1")}
        >
            {IconComponent}
            <Chip.Label>{label}</Chip.Label>
        </Chip>
    );
};

const LinkedCell = ({
    children,
    className,
    href,
    linkClassName,
}: {
    children: ReactNode;
    className?: string;
    href: string;
    linkClassName?: string;
}) => (
    <Table.Cell className={cn("whitespace-nowrap p-0!", className)}>
        <Link
            href={href}
            className={cn(
                "block size-full p-2.5 no-underline outline-none focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:ring-inset",
                linkClassName,
            )}
        >
            {children}
        </Link>
    </Table.Cell>
);

const SkeletonCell = ({ width }: { width: string }) => (
    <Table.Cell>
        <SkeletonLine
            blockHeight={16}
            className={cn("rounded-md", width)}
            maxWidth={100}
            minWidth={100}
        />
    </Table.Cell>
);