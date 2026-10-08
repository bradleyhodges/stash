import dayjs from "dayjs";

export const Tenure = ({ startDate }: { startDate: string }) => {
    const tenure = dayjs().diff(dayjs(startDate), "day");
    const years = Math.floor(tenure / 365);
    const months = Math.floor((tenure % 365) / 30);
    const days = tenure % 30;
    return (
        <div className="flex items-center gap-1">
            <span className="flex items-center gap-1">
                <span>
                    {years} years{months > 0 && ","}
                </span>
                {months > 0 && (
                    <span>
                        {months} months{days > 0 && ","}
                    </span>
                )}
                {days > 0 && <span>{days} days</span>}
            </span>
        </div>
    );
};
