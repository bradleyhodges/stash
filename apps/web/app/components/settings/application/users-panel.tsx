import { Button } from "@repo/design-system/components/kumo/components/button";
import type { AdminSettingsState } from "@repo/notifications/store";
import type { ReactNode } from "react";
import { SelectField } from "../../wealth/forms/select-field";
import { Section, SectionContent } from "../../wealth/shared/section";
import type { SettingsAction } from "../shared/use-settings-action";

export function UsersPanel({
    state,
    page,
    onPage,
    roles,
    onRoleChange,
    busy,
    action,
    heading,
}: {
    state: AdminSettingsState;
    page: number;
    onPage: (page: number) => void;
    roles: Record<string, "admin" | "user">;
    onRoleChange: (id: string, role: "admin" | "user") => void;
    busy: boolean;
    action: SettingsAction;
    heading: ReactNode;
}) {
    return (
        <Section>
            {heading}
            <SectionContent>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-150 text-left text-sm">
                        <thead>
                            <tr className="text-kumo-subtle text-sm">
                                <th className="pb-3">Person</th>
                                <th className="pb-3">Role</th>
                                <th className="pb-3 text-right">Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {state.users.map((user) => (
                                <tr
                                    key={user.id}
                                    className="border-kumo-line border-t"
                                >
                                    <td className="py-4">
                                        <strong className="font-medium">
                                            {user.name ?? user.username}
                                        </strong>
                                        {user.isCurrentUser && (
                                            <span className="ml-2 text-kumo-subtle text-xs">
                                                (you)
                                            </span>
                                        )}
                                        <p className="mt-1 text-kumo-subtle text-sm">
                                            {user.email}
                                        </p>
                                    </td>

                                    <td className="w-44 py-4">
                                        <SelectField
                                            label={`Role for ${user.username}`}
                                            value={roles[user.id] ?? user.role}
                                            // Self-demotion would lock this administrator out of settings.
                                            disabled={user.isCurrentUser}
                                            hint={
                                                user.isCurrentUser
                                                    ? "Another administrator must change your role"
                                                    : undefined
                                            }
                                            onValueChange={(value) => {
                                                if (
                                                    value === "admin" ||
                                                    value === "user"
                                                )
                                                    onRoleChange(
                                                        user.id,
                                                        value,
                                                    );
                                            }}
                                        >
                                            <option value="user">User</option>
                                            <option value="admin">Admin</option>
                                        </SelectField>
                                    </td>

                                    <td className="py-4 text-right">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={
                                                busy ||
                                                user.isCurrentUser ||
                                                !roles[user.id] ||
                                                roles[user.id] === user.role
                                            }
                                            onClick={() =>
                                                action(
                                                    {
                                                        action: "role",
                                                        userId: user.id,
                                                        role: roles[user.id],
                                                    },
                                                    "Role updated.",
                                                )
                                            }
                                        >
                                            Update role
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="flex items-center justify-between text-kumo-subtle text-sm">
                    <span>
                        {state.userCount} people · Page {page}
                    </span>
                    <div className="flex gap-2">
                        <Button
                            variant="ghost"
                            disabled={page === 1}
                            onClick={() => onPage(page - 1)}
                        >
                            Previous
                        </Button>
                        <Button
                            variant="ghost"
                            disabled={page * 50 >= state.userCount}
                            onClick={() => onPage(page + 1)}
                        >
                            Next
                        </Button>
                    </div>
                </div>
            </SectionContent>
        </Section>
    );
}
