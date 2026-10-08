import type { ReactNode } from "react";

type UnauthenticatedSubroutesLayoutProperties = {
    readonly children: ReactNode;
};

const UnauthenticatedSubroutesLayout = async ({
    children,
}: UnauthenticatedSubroutesLayoutProperties) => {
    return <main>{children}</main>;
};

export default UnauthenticatedSubroutesLayout;
