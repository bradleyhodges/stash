import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Request blocked | Stash",
    description: "This request was blocked by the firewall.",
    robots: { index: false, follow: false },
};

const FirewallPage = () => {
    return (
        <div>
            <h1>Firewall</h1>
        </div>
    );
};

export default FirewallPage;
