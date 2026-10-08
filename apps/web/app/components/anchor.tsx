export const Anchor = ({ anchor }: { anchor: string }) => {
    return (
        <span
            id={anchor}
            aria-hidden="true"
            className="pointer-events-none select-none opacity-0"
        />
    );
};
