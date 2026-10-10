# Transaction list and import checks

The list reads the saved Redbark cache. It defaults to all history; explicit
account/date filters still apply. The server searches bank descriptions, merchant
names, references and identified merchant brands before counting and paging.
Page sizes are 10, 25, 50 and 100. Rows have a stable composite identity and a
stable date/connection/account/transaction ordering. Cash-flow charts use the
same search and need a bounded date period.

## Source labels and images

- Transfers use a unique reciprocal pair with opposite amounts, the same currency,
  a shared bank reference and dates within three days, or a unique explicit account
  number. Both accounts must belong to the user. Coincidental amounts alone are
  insufficient. The search includes transactions outside the visible page.
- Incoming transfers name the source; outgoing transfers name the destination
  when known. The image always belongs to the source bank. Unknown sources stay
  generic. Bank images reuse `BankLogo` with `useDomainIcon`, prioritising
  Brandfetch exactly as the accounts page does.
- Posted income reuses Income's manual assignments and rules, including its
  ambiguity and currency/account checks. Salary labels use the employer; rental
  labels use the linked property. Debits and pending credits are not classified
  as salary receipts.
- Employer images come from existing, unexpired merchant artwork matched to the
  linked employer's domain or ABN. The private route verifies employment and
  employer ownership before serving an image or honouring an ETag.
- The original bank description is never changed and is shown on hover.
- The named account, employer or property in a source title links to its record.
  Salary links open the employment record, and rental links open the property
  rather than the rental stream. Destinations focus the matching row/card after
  loading, seeking subsequent collection pages if needed. Unmatched incoming
  transfers remain plain text.

## Read-only production audit, 10 October 2026

- 3,581 active cached transactions, including 30 in October.
- All 3,581 raw transaction resources have projected transaction rows.
- No missing connections, missing accounts or mismatched account/user ownership.
- Latest cached transaction date: 8 October 2026.
- Recent transaction jobs failed with `parameter_invalid` for `to`: a Postgres
  timestamp string was being sent where Redbark requires RFC 3339. A read-only
  upstream probe reproduced HTTP 400, then returned HTTP 200 with the corrected
  date. The consumer normalises both newly discovered jobs and persisted retry
  windows. This check did not replay or alter production jobs.

The live schema had not yet received
`20261010044150_transaction_merchant_rules.sql` during this audit. Apply that
existing merchant-catalogue migration before running the current consumer, then
verify a completed transaction scan and updated cache observations. Historical
failed jobs remain audit evidence; a successful provider probe alone does not
mean the saved cache has been refreshed.
