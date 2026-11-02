import type { ReactNode } from "react";

interface UnauthenticatedSubroutesLayoutProperties {
    readonly children: ReactNode;
}

const UnauthenticatedSubroutesLayout = async ({
    children,
}: UnauthenticatedSubroutesLayoutProperties) => {
    return <main>{children}</main>;
};

export default UnauthenticatedSubroutesLayout;
