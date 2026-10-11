export function PlanningError({ message }: { message: string | null }) {
    return message ? (
        <p
            role="alert"
            className="border-destructive border-l-2 pl-4 text-destructive text-sm leading-6"
        >
            {message}
        </p>
    ) : null;
}
