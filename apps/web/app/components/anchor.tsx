export const Anchor = ({ anchor }: { anchor: string }) => {
    return (
        <span
            id={anchor}
            aria-hidden="true"
            className="pointer-events-none opacity-0 select-none"
        />
    );
};
