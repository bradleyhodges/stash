# Interface polish audit

The Accounts page is the visual reference and is protected from edits. Preserve the user's compound pay input and shared input work. Use the existing component library and real data; do not add placeholder charts or create financial records for testing.

## Completion checklist

- [ ] Shared forms: readable controls, associated labels, optional contextual help, grouped amounts and schedules, masks with correct submission and validation.
- [ ] Property, vehicles, other assets: scannable identity, value and finance; every supported detail remains editable.
- [ ] Liabilities: balance and repayment hierarchy, appropriate progress, clear payment split.
- [ ] Income: employer and rental setup, receipts, rules and Stripe settings.
- [ ] Investments and super: position/value hierarchy and usable entry forms.
- [ ] Bills: readable calendar and mobile agenda, useful upcoming totals.
- [ ] Budget and goals: concise forms and readable lists, review previous chart work.
- [ ] Transactions and overview: review chart density, filters and contextual help.
- [ ] Planning: readable calculator inputs, useful results, secondary assumptions disclosed.
- [ ] History and rules: clear filters, actions, table hierarchy and empty states.
- [ ] User preferences and notifications: grouped settings and accessible controls.
- [ ] Application settings: admin configuration, users, provider forms and delivery status.
- [ ] Desktop/mobile browser review, keyboard operation, reduced motion and validation.

## Motion audit and implementation

| Area | Trigger | Intended feedback | Implementation |
| --- | --- | --- | --- |
| Form disclosures | Open/close | Reveal optional fields without losing values | Existing opacity/4px translate and chevron rotation, reduced-motion fallback |
| Page actions | Hover/press | Make interactive actions obvious | Specific colour/transform transitions, 0.96 press where appropriate |
| Filters and tabs | Selection | Preserve focus and explain the selected view | Existing tab indicator, no repeated page entrance |
| Finance cards | Hover/focus | Highlight available actions without suggesting the whole card is clickable | Local surface transition only |
| Charts | Data/period change | Keep comparisons stable | Avoid animated values and animated axes; exact values remain accessible |

## Verification rules

Use existing records for viewing and cancel form edits. Check compound fields through component tests and inspect forms at desktop and phone widths. Verify Accounts source against its starting hash. Commit only this work, preserving concurrent edits.
