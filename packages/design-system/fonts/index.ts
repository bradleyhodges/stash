import { cn } from "cnfast";
import { GeistMono } from "geist/font/mono";
import { Figtree, Inter } from "next/font/google";

const inter = Inter({
    subsets: ["latin"],
    variable: "--font-inter",
});

const figtree = Figtree({
    subsets: ["latin"],
    weight: ["300", "400", "500", "600", "700", "800", "900"],
    variable: "--font-figtree",
});

export const fonts = cn(
    GeistMono.variable,
    figtree.variable,
    inter.variable,
    "touch-manipulation font-sans antialiased",
);

export const font = {
    GeistMono,
    inter,
    figtree,
};
