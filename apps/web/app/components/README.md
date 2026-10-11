# Component ownership and rendering

Keep components with the feature that uses them. A folder should make its page, forms, collections and supporting logic easy to find. A file can contain several closely related components; split it when those components have different responsibilities or reasons to change.

## Where things belong

| Folder | Responsibility |
| --- | --- |
| `wealth/accounts` | Account query, filters, grouped list and rows |
| `wealth/assets` | Property, vehicle and other asset collections, dialogs and fields |
| `wealth/budget` | Budget tabs, plan subscription, allocations and payday guidance |
| `wealth/bills` | Calendar and recurring-payment suggestions |
| `wealth/goals` | Goal cards, funding and record actions |
| `wealth/investments`, `wealth/liabilities`, `wealth/super`, `wealth/history` | Record collections and their editing workflows |
| `wealth/transactions`, `wealth/rules`, `wealth/overview` | Transaction review, rule management and the dashboard |
| `wealth/cash-flow` | Cash-flow presentation shared by Transactions and the dashboard |
| `wealth/planning` | Calculator controllers, inputs, results and scenario controls |
| `income` | Employment, rent, matching rules, receipts and Stripe connection settings |
| `settings` | Preferences, notification delivery, application administration and digest preview |
| `wealth/shared` | Shared page layout, sections, feedback, navigation and financial presentation |
| `wealth/forms` | Dialog behavior, field controls, form layout and value readers |
| `layout` | Application header and sidebar |

Financial calculations, schemas, queries and mutation contracts belong in the existing `lib` and package layers. Moving presentation does not justify duplicating those rules in a component.

## Server composition and client interaction

Routes and feature `*-page.tsx` components compose the page on the server. They own Workspace, static headings, explanations and navigation. Client controllers own browser state, query subscriptions, filters and mutation events. Import fields, dialogs and tables directly from their modules.

This component directory lives under Next.js `app`. Avoid reserved routing filenames here: `page.tsx` creates a route even inside a component folder. Use descriptive names such as `budget-page.tsx`, `form-layout.tsx` and `scenario-error.tsx`. The architecture test rejects reserved routing filenames throughout this tree.

Removing `"use client"` from a helper does **not** make it a Server Component when a client module imports it. The client boundary applies transitively. To keep static content on the server while it sits inside an interactive controller, create that content in the server page and pass it as `children` or a `ReactNode` slot:

```tsx
// Server page
<AccountsProvider>
    <Workspace title="Accounts" actions={<AccountsRefresh />}>
        <AccountsContent
            sectionHeader={
                <SectionHeader>
                    <SectionTitle>Connected accounts</SectionTitle>
                </SectionHeader>
            }
        />
    </Workspace>
</AccountsProvider>
```

The provider passes children through. It must not import the page or Workspace. A client component can consume a server-created slot without importing its implementation. Keep event callbacks within the client tree; ordinary functions cannot be passed from the server to a client component.

Share one query owner when the page action and its content need the same result. Do not add subscriptions merely to recover data that the parent already holds. A provider is useful for distant siblings such as a page action and a paginated collection; ordinary props work well for a nearby table or field group.

Dynamic chart imports that disable server rendering stay in client modules. A server page can still compose their headings and explanations.

## Compose sections explicitly

`Section`, `SectionHeader`, `SectionTitle`, `SectionDescription` and `SectionContent` accept native element props and merge classes. Children are unrestricted. Put body spacing on `SectionContent`, and heading or action styles on their own elements.

```tsx
<Section>
    <SectionHeader>
        <SectionTitle className="flex items-center gap-2">
            Connected accounts
            <HelpCallout>
                <HelpCalloutTrigger aria-label="About connected accounts" />
                <HelpCalloutContent>
                    <HelpCalloutTitle>Connected accounts</HelpCalloutTitle>
                    <HelpCalloutDescription>
                        These are saved bank-feed observations.
                    </HelpCalloutDescription>
                </HelpCalloutContent>
            </HelpCallout>
        </SectionTitle>
        <AccountsRefresh />
    </SectionHeader>
    <SectionContent className="space-y-0 p-0!">
        {/* Collection or other content */}
    </SectionContent>
</Section>
```

The help trigger needs an accessible label. Use the individual help primitives for custom content; `InfoPopover` is a convenience for a title and one explanation.

## Preserve behavior during extraction

- Keep pagination, URL state and filter reset rules with the collection controller.
- Keep selected records available when choices are paginated or the original record is archived.
- Preserve request identities across mutation retries, unavailable amounts, currency boundaries and stale-data explanations.
- Keep hidden optional form fields mounted when their values must submit. Preserve invalid-field disclosure and focus behavior.
- Keep menu-triggered dialogs outside menus that unmount, with a persistent return-focus target.
- Keep linked-record seeking and durable highlight markers when target rows can appear on later pages.
- Import form value readers separately from interactive controls. Do not import an entire feature form for a small shared helper.

`lib/components/component-boundaries.test.tsx` checks server page composition, transitive client imports and component cycles. Behavior tests cover the affected forms and collections. Production builds remain necessary to validate Next.js boundaries and generated routes. Smaller modules improve ownership and change isolation; measure hot-reload timings before claiming a speed improvement.
