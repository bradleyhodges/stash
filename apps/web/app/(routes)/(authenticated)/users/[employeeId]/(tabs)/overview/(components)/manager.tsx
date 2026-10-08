import { Avatar } from "@repo/design-system/components/avatar";
import { cn } from "@repo/design-system/lib/utils";
import { routes } from "@/app/conf/routes";
import type { Employee } from "@/app/utils/getEmployeeFromId";
import { Link } from "@/lib/link";

export const Manager = ({
    manager,
    className,
}: {
    manager: Employee | Employee["Manager"];
    className?: string;
}) => {
    const managerName = [manager?.FirstName, manager?.LastName]
        .filter(Boolean)
        .join(" ");

    return (
        <Link
            className={cn(
                "inline-flex! w-fit flex-row! items-center gap-2 font-semibold text-inherit transition-all hover:text-blue-600 hover:[&>p]:underline",
                className,
            )}
            href={
                routes.users.children?.manageUser?.path?.replace(
                    ":id",
                    manager.ID.toString(),
                ) as string
            }
            naked
        >
            <Avatar
                name={managerName}
                image={manager?.Avatar ?? undefined}
                className="inline-flex size-6"
                size="xs"
            />
            <p className="truncate text-truncate-scroll decoration-2 underline-offset-3">
                <span>{managerName}</span>
                <span className="pl-2 font-medium opacity-50">
                    {manager?.JobTitle?.Description}
                </span>
            </p>
        </Link>
    );
};
