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
import { Spinner } from "@repo/design-system/components/spinner";
import { Timestamp } from "@repo/design-system/components/time/timestamp";
import { parseTemporal } from "@repo/design-system/lib/time/parse";
import type { Transaction } from "@repo/redbark/types";
import { cn } from "cnfast";
import { default as currency } from "currency.js";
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
import type { SuccessfulResponse } from "@/app/api/transactions/route";
import { routes } from "@/app/conf/routes";
import { useUser } from "@/app/context/user/useUser";
import { useApi } from "@/app/hooks/useApi";

const EVENT_TABLE_SKELETON_ROW_IDS = ["a", "b", "c", "d", "e"] as const;

export const TransactionList = () => {
    const { user } = useUser();
    const { data, isPending, error, refetch } = useApi<
        SuccessfulResponse["data"]
    >("/transactions", {
        method: "POST",
    });

    const columnCount = 7;
    const hasError = Boolean(error) || data?.meta?.success === false;
    const hasRows = Boolean(data?.data?.length);

    return (
        <LayerCard className="mt-8">
            <LayerCard.Secondary
                icon={ClipboardClockIcon}
                iconClassName="mt-0.5"
            >
                Transactions
            </LayerCard.Secondary>

            <LayerCard.Primary className="p-0!" aria-busy={isPending}>
                <div className="overflow-x-auto">
                    <Table className="min-w-170 text-sm">
                        <Table.Header
                            className="sticky top-0 z-10 border-kumo-line border-b bg-white backdrop-blur-xs"
                            variant="compact"
                        >
                            <Table.Row>
                                <Table.Head>Description</Table.Head>
                                <Table.Head>Date</Table.Head>
                                <Table.Head>Amount</Table.Head>
                                <Table.Head>Account</Table.Head>
                                <Table.Head>Category</Table.Head>
                                <Table.Head className="w-14 text-right">
                                    <span className="sr-only">Actions</span>
                                </Table.Head>
                            </Table.Row>
                        </Table.Header>

                        <Table.Body aria-live="polite">
                            {isPending &&
                                EVENT_TABLE_SKELETON_ROW_IDS.map((rowId) => (
                                    <Table.Row key={`event-skeleton-${rowId}`}>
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

                            {!isPending && hasError && (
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

                            {!isPending && !hasError && !hasRows && (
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

                            {!isPending &&
                                !hasError &&
                                (data?.data as Transaction[])?.map((item) => {
                                    const href =
                                        routes.transactions.children?.transaction?.path.replace(
                                            ":id",
                                            item.id,
                                        ) ?? "";

                                    return (
                                        <Table.Row
                                            key={item.id}
                                            className="group/row"
                                        >
                                            <LinkedCell href={href}>
                                                {item.description}
                                            </LinkedCell>
                                            <LinkedCell
                                                className="font-medium"
                                                href={href}
                                            >
                                                <Timestamp
                                                    value={item.datetime}
                                                    format="D MMM YYYY"
                                                    fallback="Not set"
                                                />
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                {user?.currency !==
                                                item.amount?.currency?.toUpperCase()
                                                    ? `${item.amount?.currency?.toUpperCase()}`
                                                    : ""}
                                                {item.amount?.amount
                                                    ? currency(
                                                          item.amount?.amount,
                                                          {
                                                              fromCents: true,
                                                          },
                                                      ).format()
                                                    : "—"}
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                {item.account}
                                            </LinkedCell>
                                            <LinkedCell href={href}>
                                                {item.category}
                                            </LinkedCell>
                                            <Table.Cell className="w-14 py-0! text-right">
                                                <div className="relative -my-2 flex justify-end">
                                                    <LinkButton
                                                        href={href}
                                                        aria-label="View transaction"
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
