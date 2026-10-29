import { toPublicId } from "@repo/database/records/identifiers";

import { BusinessLogo } from "../../wealth/shared/business-logo";

export function EmployerLogo({
    id,
    domain,
    className,
}: {
    id?: string | null;
    domain?: string | null;
    className?: string;
}) {
    return (
        <BusinessLogo
            sources={[
                id ? `/api/employers/${toPublicId("employer", id)}/logo` : null,
            ]}
            domain={domain}
            containerClassName={className}
        />
    );
}
