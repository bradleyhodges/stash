# Budget editor reliability and payees

Work on `master`, following the user's request to proceed without questions. Keep the current Stash components, typography and category colors. Apply AntiSlop during implementation; no skill installation or design changes are required.

## Save and recovery

- Reproduce the pasted request using read-only diagnostics. Check its owner and revision before applying any data.
- Treat selected booked expenses as explicitly linked history. Future rule conditions apply to automatic matches; owner, currency, transfer and exclusive-link checks still apply to every selected payment.
- Keep owner locking, stale revision checks and idempotency for a save. Isolate item, rule and archive failures with savepoints; return a typed result listing successful and failed operations.
- Retain failed edits and rules in the editor with the new server revision. Show actionable item errors and keep navigation protection until they are saved or discarded.
- Apply and verify the exact attached amounts, dates, categories, priorities, accounts, loan extras, rules and ordering. Keep private recovery evidence outside Git.

## Editor and matching

- Fix category interaction without moving an open dialog between groups. Use stable saved/draft rows for the table and a separate modal preview for totals.
- Sort selection choices alphabetically, share priority icons, protect tab changes, and use category metadata consistently in charts.
- Offer selected-payment prefills after Use this rule. Amount is the selected average plus 10%; infer cadence and next due with at least two payments. Show suggestions before applying.
- Support alternative merchant descriptors in a rule. Bi-monthly means every two months.
- Add description and tags to budget assignments, with bounded server validation and a migration.
- Use the requested Origin UI Emblor inner tags for budget tags and matching description phrases. Preserve spaces and commas within a phrase, support Enter and blur, and name removal buttons for assistive technology.

## Payees and categories

- Store owner-scoped canonical payees, backfill existing names, preserve the merchant field for older clients, and autocomplete saved names.
- Provide a sidebar Payees page with create, rename, archive and safe deletion.
- Add Subscriptions, Treats and wants, Hobbies and Business to the Budget category catalogue, validation, selectors and color/icon mapping.

## Validation

Use regression tests for partial saves/retries/ownership, selected payments, prefills, metadata, totals and navigation. Run scoped type checks, unit/component tests and rollback-only database integration tests. Inspect the combined diff and commit coherent slices. Report separately what is committed, what data is restored, and what is deployed.
