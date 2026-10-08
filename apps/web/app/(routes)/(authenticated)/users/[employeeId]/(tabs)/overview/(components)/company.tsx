import BaycorpLogo from "@repo/design-system/branding/ccg/brands/baycorp.png";
import CHLegalLogo from "@repo/design-system/branding/ccg/brands/clhlawyers.png";
import CollectionHouseLogo from "@repo/design-system/branding/ccg/brands/collectionhouse.jpg";
import CreditCorpGroupLogo from "@repo/design-system/branding/ccg/brands/creditcorpgroup.png";
import CreditCorpSolutionsUSLogo from "@repo/design-system/branding/ccg/brands/creditcorpsolutions.png";
import CreditCorpSolutionsUKLogo from "@repo/design-system/branding/ccg/brands/creditcorpuk.png";
import LifestyleLoansLogo from "@repo/design-system/branding/ccg/brands/lifestyleloans.png";
import { cn } from "cnfast";
import Image from "next/image";
import type { Employee } from "@/app/utils/getEmployeeFromId";

export const EmployeeCompany = ({
    companyDescription,
    className,
}: {
    companyDescription: Employee["Company"]["Description"];
    className?: string;
}) => {
    const CompanyLogo = () => {
        const d = companyDescription?.toLowerCase();

        if (d?.includes("credit corp solutions")) {
            return CreditCorpSolutionsUSLogo;
        } else if (d?.includes("clh legal")) {
            return CHLegalLogo;
        } else if (d?.includes("clh") || d?.includes("collection house")) {
            return CollectionHouseLogo;
        } else if (d?.includes("baycorp")) {
            return BaycorpLogo;
        } else if (d?.includes("lifestyle")) {
            return LifestyleLoansLogo;
        } else if (d?.includes("(uk)")) {
            return CreditCorpSolutionsUKLogo;
        } else {
            return CreditCorpGroupLogo;
        }
    };

    return (
        <Image
            src={CompanyLogo()}
            alt={companyDescription}
            className={cn("w-auto", className)}
        />
    );
};
