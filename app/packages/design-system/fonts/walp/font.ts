// Source: https://nullmesh-games.itch.io/wa-license-plate-font

import localFont from "next/font/local";

export const WALP = localFont({
    src: [
        {
            path: "./WALicensePlateFont-Monospace.otf",
            weight: "400",
            style: "normal",
        },
    ],
    display: "swap",
    variable: "--font-walp",
});
