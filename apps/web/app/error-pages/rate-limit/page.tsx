import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Too many requests | Stash",
    description: "Please wait before trying your request again.",
    robots: { index: false, follow: false },
};

const RateLimitPage = () => {
    return (
        <div>
            <h1>Rate Limit</h1>
        </div>
    );
};

export default RateLimitPage;
