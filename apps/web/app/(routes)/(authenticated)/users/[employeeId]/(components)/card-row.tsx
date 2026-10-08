import { cn } from "cnfast";

export const CardRow = ({
    label,
    value,
    className,
}: {
    label: React.ReactNode | string | number;
    value: React.ReactNode | string | number;
    className?: string;
}) => {
    return (
        <div
            className={cn(
                "flex flex-col gap-1.5 border-kumo-hairline border-b px-5 py-3.5",
                className,
            )}
        >
            {typeof label === "string" || typeof label === "number" ? (
                <p className="font-semibold text-gray-700 leading-none">
                    {label?.toString() ?? ""}
                </p>
            ) : (
                label
            )}
            {typeof value === "string" || typeof value === "number" ? (
                <p className="select-text truncate text-[#1c1d1d] text-base text-truncate-scroll leading-none">
                    {value?.toString() ?? ""}
                </p>
            ) : (
                value
            )}
        </div>
    );
};
