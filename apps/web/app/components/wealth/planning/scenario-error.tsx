export function PlanningError({ message }: { message: string | null }) {
    return message ? (
        <p
            role="alert"
            className="border-l-2 border-destructive pl-4 text-sm leading-6 text-destructive"
        >
            {message}
        </p>
    ) : null;
}
