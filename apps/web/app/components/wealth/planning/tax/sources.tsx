import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { TAX_RULES_VERSION, TAX_SOURCES } from "@/lib/finance/tax";

export function TaxSources() {
    return (
        <Collapsible className="border-kumo-line border-t pt-5">
            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left font-medium text-sm focus-visible:outline-2 focus-visible:outline-primary">
                Official sources & calculation version
            </CollapsibleTrigger>
            <CollapsibleContent keepMounted>
                <div className="mt-4 space-y-3 text-kumo-subtle text-sm leading-6">
                    <p>
                        {TAX_RULES_VERSION} · rules reviewed 9 October 2026.
                        Estimates apply the resident brackets, non-refundable
                        LITO, single Medicare phase-in and marginal HELP rates.
                        No proposed tax changes are assumed.
                    </p>
                    <ul className="grid gap-1 sm:grid-cols-2">
                        {TAX_SOURCES.map((source) => (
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
