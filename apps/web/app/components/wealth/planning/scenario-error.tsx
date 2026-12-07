import type { JSX } from "react";

export const PlanningError = ({
    message,
}: {
    message: string | null;
}): JSX.Element | null => {
    return message ? (
        <p
            role="alert"
            className="border-l-2 border-destructive pl-4 text-sm leading-6 text-destructive"
        >
            {message}
        </p>
    ) : null;
};
