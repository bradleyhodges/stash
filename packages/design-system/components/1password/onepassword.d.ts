import type { OPItemType } from "@1password/save-button";
import type * as React from "react";

declare module "react" {
    namespace JSX {
        interface IntrinsicElements {
            "onepassword-save-button": React.DetailedHTMLProps<
                React.HTMLAttributes<HTMLElement> & {
                    "data-onepassword-type": OPItemType;
                    value: string;
                    "data-theme"?: "light" | "dark";
                    class?: "black" | "white";
                    padding?: "normal" | "compact" | "none";
                    lang?: string;
                },
                HTMLElement
            >;
        }
    }
}
