import { toPublicId } from "@repo/shared/records/identifiers";
import type { ReactElement } from "react";
import { BusinessLogo } from "../../wealth/shared/business-logo";

export const EmployerLogo = ({
    id,
    domain,
    className,
}: {
    id?: string | null;
    domain?: string | null;
    className?: string;
}): ReactElement => {
    return (
        <BusinessLogo
            sources={[
                id ? `/api/employers/${toPublicId("employer", id)}/logo` : null,
            ]}
            domain={domain}
            containerClassName={className}
        />
    );
};
