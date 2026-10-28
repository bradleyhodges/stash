import { serviceMessage } from "@/lib/instance-services/errors";

export function ServiceFeedback({
    error,
    message,
}: {
    error: unknown;
    message: string;
}) {
    return (
        <>
            {error ? (
                <p
                    role="alert"
                    className="mt-3 text-red-700 text-sm dark:text-red-400"
                >
                    {serviceMessage(
                        error,
                        "The operation could not be confirmed. Refresh and try again.",
                    )}
                </p>
            ) : null}
            {message && (
                <p role="status" className="mt-3 text-primary text-sm">
                    {message}
                </p>
            )}
        </>
    );
}
