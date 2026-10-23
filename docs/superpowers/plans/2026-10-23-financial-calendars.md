# Financial calendars and statistics implementation plan

Goal: integrate simple-statistics, date-holidays and rrule into existing Stash workflows.

Architecture: preserve date-only calendar semantics and existing monthly anchoring. Validate configuration and recurrence exceptions at write boundaries. Keep holiday datasets on the server and expose only location choices and payment guidance. Existing instance configuration is singleton administrator configuration, so signup must not overwrite another user's instance settings.

Constraints: work on master; preserve pre-existing dependency edits including driver.js; no questions; reuse existing controls and styling; no automatic payment rescheduling or promises about bank processing.

## Tasks

- [x] Recurrence: bounded RRuleSet adapters, saved extra/excluded dates, existing-form controls, RFC exports, old-anchor fast-forward and regression tests. Commits fc5a603 and c62d24e.
- [x] Holidays: migrated country/region, complete installed location hierarchy, existing first-admin provisioning and settings, payment details and reminder guidance. Local AU/WA confirmed.
- [x] Statistics: simple-statistics median in recurring detection, nonfinite evidence rejected, regression tests.
- [x] Verification: focused unit/component and database integration tests, scoped lint, independent review and corrected export exception omission. Full build/typecheck attempted and blocked by existing next-config dependency and network type errors; browser visual verification remains unverified.

Review focus: UTC date-only behavior across host timezones; month-end/leap-day schedules; exclusion precedence and bounded expansion; regions below states and country-specific weekends; singleton configuration authorization and existing accounts without a location.

Design direction: existing Stash settings and financial tables. ENERGY 1 / RHYTHM 1 / MOTION 1. Existing typography, colors, spacing and controls retain visual consistency; no new decorative assets or layout changes.
