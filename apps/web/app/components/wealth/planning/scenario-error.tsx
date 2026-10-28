export function PlanningError({ message }: { message: string | null }) {
    return message ? (
        <p
            role="alert"
            className="border-destructive text-destructive border-l-2 pl-4 text-sm leading-6"
        >
            {message}
        </p>
    ) : null;
}
