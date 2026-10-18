import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Automated traffic | Stash",
    description:
        "This request was blocked because automated traffic was detected.",
    robots: { index: false, follow: false },
};

const AutomatedTrafficPage = () => {
    return (
        <div>
            <h1>Automated Traffic</h1>
        </div>
    );
};

export default AutomatedTrafficPage;
