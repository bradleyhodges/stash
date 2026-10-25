import type { Metadata } from "next";
import type { ReactNode } from "react";

type RootLayoutProperties = {
    readonly children: ReactNode;
};

export const metadata: Metadata = {
    metadataBase: new URL("http://localhost:6352"),
};

const RootLayout = ({ children }: RootLayoutProperties) => (
    <html lang="en">
        <body>{children}</body>
    </html>
);

export default RootLayout;
