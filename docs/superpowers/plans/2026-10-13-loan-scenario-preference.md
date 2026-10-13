# Historical loan scenario preference

The user requested an account preference, enabled by default. Persist it on the existing user preferences row so it follows the user across devices. A browser-only setting would not satisfy that intent; storing it with Budget preferences would couple unrelated domains.

Add an additive, non-null boolean column with default true. Read and save through an authenticated, owner-scoped preferences endpoint with the existing origin and CSRF checks. Validate a strict boolean payload; update only this preference, preserving other settings. Saving an explicit value is idempotent.

When disabled, the performance endpoint skips the public historical-rate fetch and the model omits rate evidence, scenarios and shaded ranges. Current-rate forecasts, recorded/inferred balance history and Budget acceleration savings remain available. Re-enable restores the existing scenario calculation. The Preferences page gets a Loan projections section using the existing automatic-save checkbox, loading and error patterns. Successful saves invalidate the liability-performance cache.

Implementation:

1. Add migration and database types, preference schema and owner-scoped read/write helpers. Verify missing-row defaults, false/true round trips, owner isolation and preservation of other preferences.
2. Add preferences GET/POST and client hooks; wire nullable historical-rate context into the existing performance endpoint/model. Test authentication, CSRF, invalid payloads, safe errors, disabled fetch/calculations and cache invalidation.
3. Add the existing-style preference control and tests for default enabled, persistence, pending and failed saves. Verify the live preferences page and switch both ways, restoring the original setting.
4. Run focused validation and independent review; commit only this change on the existing primary branch.
