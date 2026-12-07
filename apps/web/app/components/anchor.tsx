import type { JSX } from "react";

export const Anchor = ({ anchor }: { anchor: string }): JSX.Element => (
    <span
        id={anchor}
        aria-hidden="true"
        className="pointer-events-none opacity-0 select-none"
    />
);
