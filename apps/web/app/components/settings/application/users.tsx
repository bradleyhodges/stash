import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import type { AdminSettingsState } from "@repo/notifications/store";
import { IconCrownFilled, IconDeviceFloppy } from "@tabler/icons-react";
import type { ReactElement, ReactNode } from "react";
import { SelectField } from "../../wealth/forms/select-field";
import styles from "../../wealth/shared/workspace-motion.module.css";
import type { SettingsAction } from "../shared/use-settings-action";
import { ConfigSubsectionHeader } from "./config-section";

export const UsersPanel = ({
    state,
    page,
    onPage,
    roles,
    onRoleChange,
    busy,
    action,
}: {
    state: AdminSettingsState;
    page: number;
    onPage: (page: number) => void;
    roles: Record<string, "admin" | "user">;
    onRoleChange: (id: string, role: "admin" | "user") => void;
    busy: boolean;
    action: SettingsAction;
    heading: ReactNode;
}): ReactElement => {
    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSubsectionHeader title="People and permissions" />

            <div
                data-slot="table"
                className="m-0! w-full rounded-lg border border-kumo-line bg-kumo-tint/50 text-sm [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
                style={
                    {
                        "--cols-wide":
                            "minmax(260px,50%) minmax(260px,50%) minmax(140px,30%) minmax(100px,180px)",
                        "--row-h": "3rem",
                        "--cols-narrow": "minmax(0,1fr) auto",
                    } as React.CSSProperties
                }
            >
                <div
                    data-slot="header"
                    className="m-px grid w-full grid-cols-(--cols) items-center gap-2 px-4 py-2.5 text-base font-semibold text-kumo-subtle xl:gap-6"
                >
                    <span>User</span>

                    <span className="hidden lg:block">Email</span>

                    <span>Role</span>

                    <span className="text-right">Action</span>
                </div>

                <ol
                    aria-label="Application users"
                    className="m-0! w-full divide-y divide-kumo-line rounded-lg border-t border-kumo-line bg-accent text-sm"
                >
                    {state.users.map((user) => (
                        <li
                            key={user.id}
                            className="relative isolate grid min-h-(--row-h,3rem) w-full scroll-mt-6 grid-cols-(--cols) items-center gap-2 bg-white px-4 py-2 text-base transition-colors xl:gap-6"
                        >
                            <span>
                                <strong className="font-medium">
                                    {user.name ?? user.username}
                                </strong>

                                {user.isCurrentUser && (
                                    <Badge variant="outline" className="ml-2">
                                        <IconCrownFilled
                                            stroke={2}
                                            className="text-yellow-600 dark:text-yellow-500"
                                        />
                                        You
                                    </Badge>
                                )}
                            </span>

                            <span className="hidden text-sm text-kumo-subtle lg:block">
                                {user.email}
                            </span>

                            <span>
                                {user.isCurrentUser ? (
                                    user.role === "admin" ? (
                                        "Admin"
                                    ) : (
                                        "User"
                                    )
                                ) : (
                                    <SelectField
                                        showLabel={false}
                                        label={`Role for ${user.username}`}
                                        value={roles[user.id] ?? user.role}
                                        disabled={busy}
                                        onValueChange={(value) => {
                                            if (
                                                value === "admin" ||
                                                value === "user"
                                            )
                                                onRoleChange(user.id, value);
                                        }}
                                    >
                                        <option value="user">User</option>

                                        <option value="admin">Admin</option>
                                    </SelectField>
                                )}
                            </span>

                            <span className="flex flex-row items-center justify-end gap-2 text-right">
                                {!user.isCurrentUser && (
                                    <Tooltip>
                                        <TooltipTrigger
                                            delay={400}
                                            render={
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    aria-label={`Update role for ${user.username}`}
                                                    disabled={
                                                        busy ||
                                                        !roles[user.id] ||
                                                        roles[user.id] ===
                                                            user.role
                                                    }
                                                    onClick={() =>
                                                        action(
                                                            {
                                                                action: "role",
                                                                userId: user.id,
                                                                role: roles[
                                                                    user.id
                                                                ],
                                                            },
                                                            "Role updated.",
                                                        )
                                                    }
                                                />
                                            }
                                        >
                                            <IconDeviceFloppy
                                                className="size-4"
                                                stroke={2}
                                            />
                                        </TooltipTrigger>

                                        <TooltipContent className="px-2 py-1 text-xs">
                                            Update role
                                        </TooltipContent>
                                    </Tooltip>
                                )}
                            </span>
                        </li>
                    ))}
                </ol>
            </div>

            <div className="mt-4 flex items-center justify-between text-sm text-kumo-subtle">
                <span>
                    {state.userCount}{" "}
                    {state.userCount === 1 ? "person" : "people"}
                </span>

                <div className="flex flex-row items-center justify-end gap-2">
                    <span className="mr-3 font-medium">Page {page}</span>

                    <Button
                        variant="secondary"
                        disabled={page === 1}
                        onClick={() => onPage(page - 1)}
                    >
                        Previous
                    </Button>

                    <Button
                        variant="secondary"
                        disabled={page * 50 >= state.userCount}
                        onClick={() => onPage(page + 1)}
                    >
                        Next
                    </Button>
                </div>
            </div>
        </div>
    );
};
