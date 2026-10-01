import { Slot } from "@radix-ui/react-slot";

const Fragment = ({
    children,
    ...props
}: React.ComponentProps<typeof Slot>) => {
    return (
        <Slot {...props}>
            {/* biome-ignore lint/complexity/noUselessFragments: This fragment is necessary as the Slot properties expect only a single child, which may not always be the case with a Fragment */}
            <>{children}</>
        </Slot>
    );
};
Fragment.displayName = "Fragment";

export { Fragment };
