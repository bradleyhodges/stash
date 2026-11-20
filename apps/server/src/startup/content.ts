/** Edit startup copy here; keep task IDs aligned with the core status endpoint. */
export const startupContent = {
    title: "Stash is starting",
    description:
        "A few quick checks, then you’re in. Your page will open automatically when everything is ready.",
    note: "First starts and updates can take a little longer. You can leave this page open — we’ll take it from here.",
    footer: "Your money. Your space.",
    tasks: [
        { id: "connectivity", label: "Connect to your database" },
        { id: "recovery", label: "Check stored files and recovery state" },
        { id: "migrations", label: "Check and apply database updates" },
        { id: "web", label: "Start the web application" },
    ],
} as const;
