import localFont from "next/font/local";

// Alliance No.1 font family – includes full weight and style matrix
// We map the weights to numeric CSS font-weight values:
// Light → 300, Regular → 400, Medium → 500, SemiBold → 600,
// Bold → 700, ExtraBold → 800, Black → 900.
// Each weight has matching italic variant.

export const Alliance = localFont({
    src: [
        {
            path: "./AllianceNo1-Light.ttf",
            weight: "300",
            style: "normal",
        },
        {
            path: "./AllianceNo1-LightItalic.ttf",
            weight: "300",
            style: "italic",
        },
        {
            path: "./AllianceNo1-Regular.ttf",
            weight: "400",
            style: "normal",
        },
        {
            path: "./AllianceNo1-RegularItalic.ttf",
            weight: "400",
            style: "italic",
        },
        {
            path: "./AllianceNo1-Medium.ttf",
            weight: "500",
            style: "normal",
        },
        {
            path: "./AllianceNo1-MediumItalic.ttf",
            weight: "500",
            style: "italic",
        },
        {
            path: "./AllianceNo1-SemiBold.ttf",
            weight: "600",
            style: "normal",
        },
        {
            path: "./AllianceNo1-SemiBoldItalic.ttf",
            weight: "600",
            style: "italic",
        },
        {
            path: "./AllianceNo1-Bold.ttf",
            weight: "700",
            style: "normal",
        },
        {
            path: "./AllianceNo1-BoldItalic.ttf",
            weight: "700",
            style: "italic",
        },
        {
            path: "./AllianceNo1-ExtraBold.ttf",
            weight: "800",
            style: "normal",
        },
        {
            path: "./AllianceNo1-ExtraBoldItalic.ttf",
            weight: "800",
            style: "italic",
        },
        {
            path: "./AllianceNo1-Black.ttf",
            weight: "900",
            style: "normal",
        },
        {
            path: "./AllianceNo1-BlackItalic.ttf",
            weight: "900",
            style: "italic",
        },
    ],
    display: "swap",
    variable: "--font-alliance",
});
