import { Avatar } from "@repo/design-system/components/avatar";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/ui/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconMailFast, IconSettings } from "@tabler/icons-react";
import { routes } from "@/app/conf/routes";
import { Link } from "@/lib/link";

export const TeamName = ({
    teamName,
    teamAvatar,
    teamEmail,
    teamId,
    className,
}: {
    teamName: string;
    teamAvatar: string;
    teamEmail: string;
    teamId: number;
    className?: string;
}) => {
    return (
        <div className="flex flex-row items-stretch">
            <Link
                href={
                    routes.teams.children?.manageTeam?.path?.replace(
                        ":id",
                        teamId.toString(),
                    ) as string
                }
                className={cn(
                    "inline-flex! group w-auto flex-row! grow items-center text-inherit",
                    className,
                )}
                naked
            >
                <div className="flex flex-row items-center gap-2 px-5 py-3.5">
                    <Avatar
                        name={teamName}
                        image={teamAvatar ?? undefined}
                        className="inline-flex size-10"
                        size="sm"
                    />

                    <div className="flex flex-col gap-0.5">
                        <p className="truncate text-ellipsis font-medium decoration-2 underline-offset-3 transition-all group-hover:text-blue-600">
                            {teamName}
                        </p>

                        <span className="truncate text-ellipsis font-medium text-xs leading-none decoration-2 underline-offset-3 opacity-60 transition-all group-hover:text-blue-600">
                            {teamEmail}
                        </span>
                    </div>
                </div>

                <div className="ml-auto flex h-full w-12 items-center justify-center transition-all hover:transition-all 2xl:w-16">
                    <IconSettings
                        stroke={1.5}
                        className="size-5.5 transition-all group-hover:text-blue-600"
                    />
                </div>
            </Link>

            <Tooltip delayDuration={600}>
                <TooltipTrigger asChild>
                    <Link
                        href={`mailto:${encodeURIComponent(`"${teamName}" <${teamEmail}>`)}`}
                        className="flex h-full w-14 shrink-0 items-center justify-center border-kumo-hairline border-l py-3.5 pr-6 pl-4 transition-all hover:bg-blue-600/10 hover:text-blue-600 2xl:w-18"
                        naked
                    >
                        <IconMailFast stroke={1.4} className="size-6.5" />
                    </Link>
                </TooltipTrigger>
                <TooltipContent className="max-w-40 text-center">
                    <p>Send an email to {teamName}</p>
                </TooltipContent>
            </Tooltip>
        </div>
    );
};
