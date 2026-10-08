import { Avatar } from "@repo/design-system/components/avatar";
import { IconArrowLeft } from "@tabler/icons-react";
import { routes } from "@/app/conf/routes";
import Link from "@/lib/link";

export const Header = ({
    avatarBase64,
    employeeName,
    employeeId,
    employeeJobTitle,
}: {
    avatarBase64: string;
    employeeName: string;
    employeeId: string;
    employeeJobTitle: string;
}) => {
    return (
        <div className="h-76 w-full overflow-visible bg-blue-600 shadow-lg">
            <div className="content space-y-6 px-6 py-8 lg:px-8">
                <div className="relative isolate mb-35 h-6 w-full">
                    <Link
                        href={routes.users.path}
                        className="inline-flex! w-fit! items-center gap-2 font-bold text-shadow-md text-sm text-white tracking-[0.01em]"
                    >
                        <IconArrowLeft stroke={3} className="size-4.5" />
                        <span>Return to {routes.users.name}</span>
                    </Link>
                </div>

                <div className="flex flex-row items-center justify-start gap-5">
                    <Avatar
                        name={employeeName}
                        image={avatarBase64}
                        size="5xl"
                    />

                    <div className="flex flex-col items-start justify-start gap-1 pb-4">
                        <h1 className="font-bold text-[1.7rem] text-white leading-[1.33]">
                            {employeeName}
                        </h1>

                        <p className="flex flex-row items-start gap-3.5 text-base">
                            <span className="font-semibold text-white/80">
                                Employee ID {employeeId}
                            </span>
                            <span className="text-white/60">
                                {employeeJobTitle}
                            </span>
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};
