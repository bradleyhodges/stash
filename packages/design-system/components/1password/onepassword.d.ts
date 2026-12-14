import "react";

declare module "react" {
    namespace JSX {
        interface IntrinsicElements {
            "onepassword-save-button": React.DetailedHTMLProps<
                React.HTMLAttributes<HTMLElement> & {
                    "data-onepassword-type":
                        | "login"
                        | "credit-card"
                        | "crypto-wallet";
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
