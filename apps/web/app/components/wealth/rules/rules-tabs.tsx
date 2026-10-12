"use client";

import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { BillMatchingRulesList } from "../matching/rules-list";
import { Notice } from "../shared/notice";
import { AddRule } from "./add-rule";
import { RulesContent } from "./rules-content";

export function RulesTabs() {
    return (
        <Tabs defaultValue="categories" className="space-y-4">
            <TabsList variant="line">
                <TabsTrigger value="categories">Categorisation</TabsTrigger>
                <TabsTrigger value="bills">Bill matching</TabsTrigger>
            </TabsList>
            <TabsContent value="categories" className="space-y-4">
                <div className="flex justify-end">
                    <AddRule />
                </div>
                <RulesContent />
                <Notice>
                    Rules run in creation order; the first match wins. Matching
                    ignores capitalisation. A category you set directly on a
                    transaction always takes priority.
                </Notice>
            </TabsContent>
            <TabsContent value="bills">
                <BillMatchingRulesList />
            </TabsContent>
        </Tabs>
    );
}
