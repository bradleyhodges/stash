import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Access denied | Stash",
    description: "You do not have permission to access this page.",
    robots: { index: false, follow: false },
};

const AccessDeniedPage = async () => {
    return (
        <div>
            <h1>Access Denied</h1>
        </div>
    );
};

export default AccessDeniedPage;
