import { cn } from "cnfast";
import { GeistMono } from "geist/font/mono";
import { Figtree, Google_Sans_Flex, Inter } from "next/font/google";

const inter = Inter({
    subsets: ["latin"],
    variable: "--font-inter",
});

const figtree = Figtree({
    subsets: ["latin"],
    weight: ["300", "400", "500", "600", "700", "800", "900"],
    variable: "--font-figtree",
});

const flex = Google_Sans_Flex({
    subsets: ["latin"],
    weight: "variable",
    variable: "--font-flex",
});

export const fonts = cn(
    GeistMono.variable,
    figtree.variable,
    flex.variable,
    inter.variable,
    "touch-manipulation font-sans antialiased",
);

export const font = {
    GeistMono,
    inter,
    figtree,
    flex,
};
