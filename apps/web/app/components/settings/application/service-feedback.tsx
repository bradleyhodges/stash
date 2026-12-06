import type { ReactElement } from "react";
import { serviceMessage } from "@/lib/instance-services/errors";

export const ServiceFeedback = ({
    error,
    message,
}: {
    error: unknown;
    message: string;
}): ReactElement => {
    return (
        <>
            {error ? (
                <p
                    role="alert"
                    className="mt-3 text-sm text-red-700 dark:text-red-400"
                >
                    {serviceMessage(
                        error,
                        "The operation could not be confirmed. Refresh and try again.",
                    )}
                </p>
            ) : null}

            {message && (
                <p role="status" className="mt-3 text-sm text-primary">
                    {message}
                </p>
            )}
        </>
    );
};
