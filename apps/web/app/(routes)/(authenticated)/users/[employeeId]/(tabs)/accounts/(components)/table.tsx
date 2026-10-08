"use client";

import { Chip } from "@heroui/react";
import ActiveDirectoryLogo from "@repo/design-system/branding/services/active-directory/icon@colour.svg";
import CheckboxLogo from "@repo/design-system/branding/services/checkbox/icon@colour.svg";
import DebtrakLogo from "@repo/design-system/branding/services/debtrak/icon@colour.svg";
import FinPowerLogo from "@repo/design-system/branding/services/finpower/icon@colour.svg";
import OrecXLogo from "@repo/design-system/branding/services/orecx/icon@colour.svg";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Input } from "@repo/design-system/components/kumo/components/input";
import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { SkeletonLine } from "@repo/design-system/components/kumo/components/loader";
import { Table } from "@repo/design-system/components/kumo/components/table";
import { RelativeTimestamp } from "@repo/design-system/components/time/relative-timestamp";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import {
    IconCheck,
    IconChevronRight,
    IconColumns3,
    IconExclamationCircle,
    IconFilter2,
    IconForbid2,
    IconLink,
    IconLock,
    IconRefresh,
    IconReload,
    IconStopwatch,
    IconX,
    type TablerIcon,
} from "@tabler/icons-react";
import { cn } from "cnfast";
import { Layers2Icon } from "lucide-react";
import Image from "next/image";
import type { ComponentProps } from "react";
import { useState } from "react";

type Checked = boolean;

// import { useApi } from "@/app/hooks/useApi";

const EVENT_TABLE_SKELETON_ROW_IDS = ["a", "b", "c", "d", "e"] as const;

type UserAccount = {
    id: string;
    system:
        | "activeDirectory"
        | "debtrakAUS"
        | "debtrakCCC"
        | "debtrakUSA"
        | "orecx"
        | "checkbox";
    username: string | string[];
    displayName: string;
    instanceScope: string;
    status: "active" | "disabled" | "expired" | "lockedOut" | "softDeleted";
    lastActivity: string;
    record: unknown;
};

type ActiveDirectoryRecord = {
    SID: string;
    SAMAccountName: string;
    DisplayName: string;
    Disabled: boolean;
    Expired: boolean;
    LockedOut: boolean;
    LastLogon: string;
    PasswordLastSet: string;
};

type DebtrakRecord = {
    UserContactID: number;
    UserName: string;
    DisplayName: string;
    Inactive: boolean;
};

type OrecxRecord = {
    ID: number;
    LoginStrings: string[];
    Disabled: boolean;
    Deleted: boolean;
};

type CheckboxRecord = {
    ID: number;
    Name: string;
    Description: string;
    Disabled: boolean;
    Deleted: boolean;
};

type AccountRecord =
    | ActiveDirectoryRecord
    | DebtrakRecord
    | OrecxRecord
    | CheckboxRecord;

const INSTANCE_SCOPES: Record<UserAccount["system"], string> = {
    activeDirectory: "lan.creditcorp.com.au",
    debtrakAUS: "AU Lending (DEBTRAK)",
    debtrakCCC: "AU Contingency (DEBTRAKCCC)",
    debtrakUSA: "USA (DEBTRAKUSA)",
    orecx: "",
    checkbox: "",
};

const normaliseAccount = (
    system: UserAccount["system"],
    record: AccountRecord,
): UserAccount => {
    const base = { system, instanceScope: INSTANCE_SCOPES[system], record };

    if (system === "activeDirectory") {
        const account = record as ActiveDirectoryRecord;

        return {
            ...base,
            id: `${system}-${account.SID}`,
            username: account.SAMAccountName,
            displayName: account.DisplayName,
            status: account.LockedOut
                ? "lockedOut"
                : account.Expired
                  ? "expired"
                  : account.Disabled
                    ? "disabled"
                    : "active",
            lastActivity: account.LastLogon,
        };
    }

    if (system === "orecx") {
        const account = record as OrecxRecord;
        const username = account.LoginStrings; //.join(" / ");

        return {
            ...base,
            id: `${system}-${account.ID}`,
            username,
            displayName: username?.join(" / ") ?? "",
            status: account.Disabled
                ? "disabled"
                : account.Deleted
                  ? "softDeleted"
                  : "active",
            lastActivity: "",
        };
    }

    if (system === "checkbox") {
        const account = record as CheckboxRecord;

        return {
            ...base,
            id: `${system}-${account.ID}`,
            username: account.Name,
            displayName: account.Name,
            status: account.Disabled
                ? "disabled"
                : account.Deleted
                  ? "softDeleted"
                  : "active",
            lastActivity: "",
        };
    }

    if (
        system === "debtrakAUS" ||
        system === "debtrakCCC" ||
        system === "debtrakUSA"
    ) {
        const account = record as DebtrakRecord;

        return {
            ...base,
            id: `${system}-${account.UserContactID}`,
            username: [
                account.UserContactID.toString(),
                account.UserName,
            ].filter(Boolean),
            displayName: account.DisplayName,
            status: account.Inactive ? "disabled" : "active",
            lastActivity: "",
        };
    }

    const account = record as DebtrakRecord;

    return {
        ...base,
        id: `${system}-${account.UserContactID}`,
        username: account.UserName,
        displayName: account.DisplayName,
        status: account.Inactive ? "disabled" : "active",
        lastActivity: "",
    };
};

export const AccountsTable = () => {
    // const { data, isPending, error, refetch } = useApi<Event[]>("/events");
    const isPending = false;
    const refetch = () => {
        console.log("refetch");
    };
    const [columnVisibility, setColumnVisibility] = useState({
        username: true,
        instanceScope: true,
        status: true,
        lastActivity: true,
    });

    const data = {
        data: {
            activeDirectory: [
                {
                    SID: "S-1-5-21-1004943184-1192636217-140241971-516",
                    SAMAccountName: "BHodges",
                    DisplayName: "Bradley Hodges",
                    Disabled: false,
                    Expired: false,
                    LockedOut: false,
                    LastLogon: "2026-08-11T05:50:10+10:00",
                    PasswordLastSet: "2026-08-11T05:50:10+10:00",
                },
                {
                    SID: "S-1-5-21-1004943184-1192636217-140241971-517",
                    SAMAccountName: "adm_BHodges",
                    DisplayName: "Admin BHodges",
                    Disabled: false,
                    Expired: false,
                    LockedOut: true,
                    LastLogon: "2026-08-11T05:50:10+10:00",
                    PasswordLastSet: "2026-08-11T05:50:10+10:00",
                },
                {
                    SID: "S-1-5-21-1004943184-1192636217-140241971-518",
                    SAMAccountName: "test_bhodges",
                    DisplayName: "Brad Hodges Test Account",
                    Disabled: true,
                    Expired: false,
                    LockedOut: false,
                    LastLogon: "2026-08-11T05:50:10+10:00",
                    PasswordLastSet: "2026-08-11T05:50:10+10:00",
                },
            ],
            debtrakAUS: [
                {
                    UserContactID: 1949,
                    UserName: "BHodges",
                    DisplayName: "Bradley Hodges",
                    Inactive: false,
                },
            ],
            debtrakCCC: [
                {
                    UserContactID: 3091,
                    UserName: "BHodges",
                    DisplayName: "Bradley Hodges",
                    Inactive: false,
                },
            ],
            debtrakUSA: [
                {
                    UserContactID: 1491,
                    UserName: "BHodges",
                    DisplayName: "Bradley Hodges",
                    Inactive: false,
                },
            ],
            orecx: [
                {
                    ID: 1001,
                    LoginStrings: ["15652", "BHodges"],
                    Disabled: false,
                    Deleted: false,
                },
            ],
            checkbox: [
                {
                    ID: 1001,
                    Name: "BHodges",
                    Description: "Bradley Hodges",
                    Disabled: false,
                    Deleted: false,
                },
            ],
        },
        meta: {
            success: true,
            total: 3,
            page: 1,
            limit: 10,
            totalPages: 1,
        },
    };

    const error = null;

    const columnCount = 5;
    const isLoading = isPending && !data;
    const hasError = Boolean(error) || data?.meta?.success === false;
    const hasRows = Boolean(Object.keys(data?.data ?? {}).length > 0);

    // Each system returns records in its own shape, so normalise them into a
    // single flat list of rows for this table
    const tableData: UserAccount[] = Object.entries(data?.data ?? {}).flatMap(
        ([system, records]) =>
            records.map((record) =>
                normaliseAccount(system as UserAccount["system"], record),
            ),
    );

    return (
        <LayerCard className="mt-8">
            <LayerCard.Secondary icon={Layers2Icon} iconClassName="mt-0.5">
                User Accounts
            </LayerCard.Secondary>

            <LayerCard.Primary className="p-0!" aria-busy={isLoading}>
                <div className="overflow-x-auto">
                    <div className="flex flex-row justify-between gap-4 border-kumo-hairline border-b bg-gray-50 p-2">
                        <div className="flex shrink-0 grow flex-row gap-3">
                            <div className="relative isolate w-full max-w-80">
                                <div className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 flex size-8 items-center justify-center">
                                    <IconFilter2
                                        stroke={2}
                                        className="size-4 opacity-40"
                                    />
                                </div>

                                <Input
                                    className="z-0 flex h-8 w-full flex-row items-center gap-1.5 py-1.5 pl-8"
                                    placeholder="Filter by username, ID, or display name"
                                />
                            </div>

                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button className="flex h-8 flex-row items-center gap-1.5 py-1.5">
                                        <IconColumns3
                                            stroke={2}
                                            className="size-4"
                                        />

                                        <span className="text-sm leading-none">
                                            Columns
                                        </span>
                                    </Button>
                                </DropdownMenuTrigger>

                                <DropdownMenuContent>
                                    <DropdownMenuCheckboxItem
                                        checked={columnVisibility.username}
                                        onCheckedChange={() =>
                                            setColumnVisibility({
                                                ...columnVisibility,
                                                username:
                                                    !columnVisibility.username,
                                            })
                                        }
                                    >
                                        ID/Username
                                    </DropdownMenuCheckboxItem>
                                    <DropdownMenuCheckboxItem
                                        checked={columnVisibility.instanceScope}
                                        onCheckedChange={() =>
                                            setColumnVisibility({
                                                ...columnVisibility,
                                                instanceScope:
                                                    !columnVisibility.instanceScope,
                                            })
                                        }
                                    >
                                        Instance/Scope
                                    </DropdownMenuCheckboxItem>
                                    <DropdownMenuCheckboxItem
                                        checked={columnVisibility.status}
                                        onCheckedChange={() =>
                                            setColumnVisibility({
                                                ...columnVisibility,
                                                status:
                                                    !columnVisibility.status,
                                            })
                                        }
                                    >
                                        Status
                                    </DropdownMenuCheckboxItem>
                                    <DropdownMenuCheckboxItem
                                        checked={columnVisibility.lastActivity}
                                        onCheckedChange={() =>
                                            setColumnVisibility({
                                                ...columnVisibility,
                                                lastActivity:
                                                    !columnVisibility.lastActivity,
                                            })
                                        }
                                    >
                                        Last Activity
                                    </DropdownMenuCheckboxItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>

                        <div className="flex shrink-0 flex-row gap-3">
                            <Button className="flex h-8 flex-row items-center gap-1.5 py-1.5">
                                <IconReload stroke={2} className="size-4" />

                                <span className="text-sm leading-none">
                                    Refresh
                                </span>
                            </Button>
                            <Button
                                className="flex h-8 shrink-0 flex-row items-center gap-1.5 py-1.5"
                                variant="primary"
                            >
                                <IconLink stroke={2} className="size-4" />

                                <span className="text-sm leading-none">
                                    Link Account
                                </span>
                            </Button>
                        </div>
                    </div>

                    <Table className="min-w-170 text-sm">
                        <Table.Header
                            className="sticky top-0 z-10 border-kumo-line border-b bg-white backdrop-blur-xs"
                            variant="compact"
                        >
                            <Table.Row>
                                <Table.Head>System/Application</Table.Head>
                                <Table.Head>ID/Username</Table.Head>
                                <Table.Head>Instance/Scope</Table.Head>
                                <Table.Head>Status</Table.Head>
                                <Table.Head>Last Activity</Table.Head>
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
                                                <IconExclamationCircle
                                                    stroke={2}
                                                    className="size-4 text-kumo-warning"
                                                    aria-hidden="true"
                                                />
                                                Couldn&apos;t load user accounts
                                                right now.
                                            </div>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                icon={
                                                    <IconRefresh
                                                        stroke={2}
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
                                        This user does not have any accounts
                                        attached to them.
                                    </Table.Cell>
                                </Table.Row>
                            )}

                            {!isLoading &&
                                !hasError &&
                                tableData?.map((item) => {
                                    // const href =
                                    //     routes.users.children?.manageUser?.path.replace(
                                    //         ":id",
                                    //         item.ID.toString(),
                                    //     ) ?? "";

                                    const Logo =
                                        item.system === "activeDirectory"
                                            ? ActiveDirectoryLogo
                                            : item.system === "orecx"
                                              ? OrecXLogo
                                              : item.system === "checkbox"
                                                ? CheckboxLogo
                                                : item.system === "debtrakAUS"
                                                  ? DebtrakLogo
                                                  : item.system === "debtrakCCC"
                                                    ? DebtrakLogo
                                                    : item.system ===
                                                        "debtrakUSA"
                                                      ? DebtrakLogo
                                                      : item.system ===
                                                          "finPower"
                                                        ? FinPowerLogo
                                                        : null;

                                    const systemName =
                                        item.system === "activeDirectory"
                                            ? "Active Directory"
                                            : item.system === "orecx"
                                              ? "OrecX"
                                              : item.system === "checkbox"
                                                ? "Checkbox"
                                                : item.system === "debtrakAUS"
                                                  ? "Debtrak AUS"
                                                  : item.system === "debtrakCCC"
                                                    ? "Debtrak CCC"
                                                    : item.system ===
                                                        "debtrakUSA"
                                                      ? "Debtrak USA"
                                                      : item.system;

                                    return (
                                        <Table.Row
                                            key={item.id}
                                            className="group/row"
                                        >
                                            <Table.Cell>
                                                <div className="flex items-center gap-2 font-medium">
                                                    {Logo && (
                                                        <Image
                                                            src={Logo}
                                                            alt={item.system}
                                                            height={16}
                                                            className="h-4 w-auto overflow-hidden"
                                                        />
                                                    )}
                                                    {systemName}
                                                </div>
                                            </Table.Cell>

                                            <Table.Cell className="select-text p-0 font-mono leading-none">
                                                {Array.isArray(
                                                    item.username,
                                                ) ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {item.username.map(
                                                            (username) => (
                                                                <span
                                                                    key={
                                                                        username
                                                                    }
                                                                    className="rounded-md bg-gray-200/70 px-2 py-0.5 text-[13px] leading-none"
                                                                >
                                                                    {username}
                                                                </span>
                                                            ),
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="rounded-md bg-gray-200/70 px-2 py-0.5 leading-none">
                                                        {item.username}
                                                    </span>
                                                )}
                                            </Table.Cell>

                                            <Table.Cell>
                                                {item.instanceScope === ""
                                                    ? "—"
                                                    : item.instanceScope}
                                            </Table.Cell>

                                            <Table.Cell>
                                                <StatusChip
                                                    status={item.status}
                                                    key={item.id}
                                                />
                                            </Table.Cell>

                                            <Table.Cell>
                                                <RelativeTimestamp
                                                    value={item.lastActivity}
                                                />
                                            </Table.Cell>

                                            <Table.Cell className="w-14 py-0! text-right">
                                                <div className="relative -my-2 flex justify-end">
                                                    <Button
                                                        aria-label={`View account record for ${item.username}`}
                                                        className="transition-colors group-hover/row:bg-kumo-tint"
                                                        shape="square"
                                                        size="sm"
                                                        variant="ghost"
                                                    >
                                                        <IconChevronRight
                                                            stroke={2}
                                                            className="size-2 text-kumo-subtle"
                                                            aria-hidden="true"
                                                        />
                                                    </Button>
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

type ChipProps = ComponentProps<typeof Chip>;

export const StatusChip = ({ status }: { status: string }) => {
    let color: ChipProps["color"],
        variant: ChipProps["variant"],
        Icon: TablerIcon | "spinner",
        label: string,
        className: string;
    className = "";

    if (status === "active") {
        color = "success";
        variant = "soft";
        Icon = IconCheck;
        label = "Active";
        className = "[&_svg]:mr-0.5 [&_svg]:text-green-600/60";
    } else if (status === "disabled") {
        color = "danger";
        variant = "soft";
        Icon = IconForbid2;
        label = "Disabled";
        className = "[&_svg]:mr-0.5 [&_svg]:text-red-600/60";
    } else if (status === "expired") {
        color = "accent";
        variant = "soft";
        Icon = IconStopwatch;
        label = "Expired";
        className = "[&_svg]:mr-0.5 [&_svg]:text-blue-600/60";
    } else if (status === "lockedOut") {
        color = "accent";
        variant = "soft";
        Icon = IconLock;
        label = "Locked Out";
        className = "[&_svg]:mr-0.5 [&_svg]:text-orange-600/60";
    } else if (status === "softDeleted") {
        color = "accent";
        variant = "soft";
        Icon = IconX;
        label = "Soft Deleted";
        className = "[&_svg]:text-gray-500 text-gray-700";
    } else {
        return null;
    }

    const IconComponent = <Icon stroke={2} className="size-3.5" />;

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
