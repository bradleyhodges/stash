import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

import { TAX_PLANNING_VERSION } from "@/lib/finance/tax-planning";
import { TAX_PLANNING_SOURCES } from "@/lib/finance/tax-planning-sources";

export function TaxSources() {
    return (
        <Collapsible className="border-t border-kumo-line pt-5">
            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary">
                Official sources & calculation version
            </CollapsibleTrigger>
            <CollapsibleContent keepMounted>
                <div className="mt-4 space-y-3 text-sm leading-6 text-kumo-subtle">
                    <p>
                        {TAX_PLANNING_VERSION} · rules reviewed 18 October 2026.
                        Supports 2025–26 and 2026–27. Medicare low-income
                        thresholds reflect current legislation. Eligibility is
                        supplied by you; this estimate does not determine your
                        residency, deduction or benefit entitlement.
                    </p>
                    <ul className="grid gap-1 sm:grid-cols-2">
                        {TAX_PLANNING_SOURCES.map((source) => (
                            <li key={source.url}>
                                <a
                                    className="text-primary underline-offset-4 hover:underline dark:text-blue-300"
                                    href={source.url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    {source.title}
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
}
