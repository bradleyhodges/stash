# Stash v0.9.1

**Official Docker images now send error reports and performance data to Sentry by default on upgrade. To opt out before startup, see the instructions below.**

### New

- Search for a merchant by name, brand or location and undo a correction if you choose the wrong match (#123)
- Report a missing business or branch with an optional logo or map pin
- Choose which similar transactions on the same account to update when reporting a merchant
- Track a merchant report, cancel it before the first delivery attempt or withdraw a submitted example
- Configure daily updates for signed merchant catalogues, including matching rules, business details and logos
- Choose independently whether your instance sends error reports or performance telemetry to Sentry (#120) ([docs](https://docs.usestash.net/operations/instance-settings#diagnostics))
- Add, organise and merge categories, choose icons and manage Redbark links in Preferences → Categories
- Turn merchant contributions on or off for everyone in Application settings → General

### Improved

- Compare cash flow and spending by category side by side on the redesigned Transactions page
- See the count and total of credits unmatched to employment or rent and jump straight to income matching
- Tap a transaction row to review it on mobile and use more compact filter and export controls
- Read amounts more easily with updated typography across Transactions, Budget and the net worth overview
- Match transactions faster when searching large merchant catalogues
- Keep existing merchant logos when a catalogue update omits artwork for the same business
- Retry queued merchant reports automatically when the daily limit resets
- See which Redbark job starts an import and which one resumes unfinished work in Application settings → Jobs
- Keep using Stash while backups wait for running imports to finish
- Refresh the backup list without reloading the settings page
- See placeholders that match each section as it loads and keep reading transactions while they refresh
- Use the same 30 presets and synced Redbark categories in budgets, transaction rules, reviews and insights
- Redesigned the Bills calendar to make it easier to see your upcoming income and spending

### Fixes

- Prevent confirmed duplicate transactions from being counted twice after reconnecting a Redbark account
- Keep saved transaction links working after Stash merges duplicate bank records
- Resume long Redbark imports from the last saved page instead of losing progress at the job time limit
- Show bank history as up to date when transaction imports succeed but other Redbark tasks fail
- Keep your filters and place in the transaction list when opening and closing a review
- Preserve chart background and grid colours when reduced motion is enabled
- The browser favicon and iOS Web App icon now display the colour variant of the Stash icon
- Run Docker health checks as a non-root user and initialise writable log directories on startup
- Recheck your diagnostics choices before sending and resume reporting after a temporary connection failure
- Keep the latest merchant choice and a visible transaction when a reconnected bank retires the original account
- Retry failed withdrawals and keep access to merchant reports after undoing a local correction
- Check selected transactions for bank changes before applying a merchant correction
- Keep bill suggestions available when a bank reconnect merges two selected payments
- Open all payments on busy calendar days and see which payments still need a date or amount
- Keep unsaved calendar changes when switching preference tabs
- View cash flow trends, all spending categories and excluded transactions, including months with no income
- Keep accented and standalone categories distinct and preserve historical bank labels and transfer exclusions
- Use your renamed category for new loan repayments and leave them uncategorised if you removed the preset
- Choose category colours with the keyboard and keep the selected colour when editing a name
- Stop cancelled or superseded catalogue updates from changing which merchants can be matched with Stash Pro
- Fixed an issue where, if Stash was accessed over an insecure connection (HTTP), root portal components didn't appear

### Security

- Download the current recovery key or confirm you have saved it before starting an encrypted backup manually

### Notes

- Daily merchant report limits are 12 attempts per public IP address or 50 per verified Stash Pro instance
- Updated @hookform/resolvers to 7.0.12 for form validation and tailwind-merge to 3.7.3 for styling (#112)

# Stash v0.9.0 - A clearer view of cash flow and more control over merchant matches

**Official Docker images now send error reports and performance data to Sentry by default on upgrade. To opt out before startup, see the instructions below.**

### See where your money went

Filter Transactions by account and date to compare money in, money out and your surplus or shortfall. The spending chart shows the amount you spent in each leading category and its share of the total. [Docs](https://docs.usestash.net/features/transactions)

### Correct a merchant match

Open a transaction and search for the right business or branch. You can save the correction on your instance without sharing the transaction. If the merchant is missing, review the details before sharing an example with Stash. You can contribute without Stash Pro. [Docs](https://docs.usestash.net/features/transactions#correct-a-merchant-match)

### Reconnect a bank without losing edits

When you reconnect the same account through Redbark, Stash merges confirmed duplicates and keeps your notes, categories, bill matches and income assignments. If the two copies contain conflicting edits, Stash keeps both.

### Choose which diagnostics to share

Open Application settings → General → Diagnostics to choose what your instance shares. Error reports exclude financial records, request bodies and credentials. Performance telemetry samples operation timings and CPU usage. Administrators can disable either option before startup through Docker Compose. [Docs](https://docs.usestash.net/operations/deployment-settings#turn-off-diagnostics)

### New

- Search for a merchant by name, brand or location and undo a correction if you choose the wrong match (#123)
- Report a missing business or branch with an optional logo or map pin
- Choose which similar transactions on the same account to update when reporting a merchant
- Track a merchant report, cancel it before the first delivery attempt or withdraw a submitted example
- Configure daily updates for signed merchant catalogues, including matching rules, business details and logos
- Choose independently whether your instance sends error reports or performance telemetry to Sentry (#120) ([docs](https://docs.usestash.net/operations/instance-settings#diagnostics))
- Add, organise and merge categories, choose icons and manage Redbark links in Preferences → Categories
- Turn merchant contributions on or off for everyone in Application settings → General

### Improved

- Compare cash flow and spending by category side by side on the redesigned Transactions page
- See the count and total of credits unmatched to employment or rent and jump straight to income matching
- Tap a transaction row to review it on mobile and use more compact filter and export controls
- Read amounts more easily with updated typography across Transactions, Budget and the net worth overview
- Match transactions faster when searching large merchant catalogues
- Keep existing merchant logos when a catalogue update omits artwork for the same business
- Retry queued merchant reports automatically when the daily limit resets
- See which Redbark job starts an import and which one resumes unfinished work in Application settings → Jobs
- Keep using Stash while backups wait for running imports to finish
- Refresh the backup list without reloading the settings page
- See placeholders that match each section as it loads and keep reading transactions while they refresh
- Use the same 30 presets and synced Redbark categories in budgets, transaction rules, reviews and insights
- Redesigned the Bills calendar to make it easier to see your upcoming income and spending

### Fixes

- Prevent confirmed duplicate transactions from being counted twice after reconnecting a Redbark account
- Keep saved transaction links working after Stash merges duplicate bank records
- Resume long Redbark imports from the last saved page instead of losing progress at the job time limit
- Show bank history as up to date when transaction imports succeed but other Redbark tasks fail
- Keep your filters and place in the transaction list when opening and closing a review
- Preserve chart background and grid colours when reduced motion is enabled
- The browser favicon and iOS Web App icon now display the colour variant of the Stash icon
- Run Docker health checks as a non-root user and initialise writable log directories on startup
- Recheck your diagnostics choices before sending and resume reporting after a temporary connection failure
- Keep the latest merchant choice and a visible transaction when a reconnected bank retires the original account
- Retry failed withdrawals and keep access to merchant reports after undoing a local correction
- Check selected transactions for bank changes before applying a merchant correction
- Keep bill suggestions available when a bank reconnect merges two selected payments
- Open all payments on busy calendar days and see which payments still need a date or amount
- Keep unsaved calendar changes when switching preference tabs
- View cash flow trends, all spending categories and excluded transactions, including months with no income
- Keep accented and standalone categories distinct and preserve historical bank labels and transfer exclusions
- Use your renamed category for new loan repayments and leave them uncategorised if you removed the preset
- Choose category colours with the keyboard and keep the selected colour when editing a name
- Stop cancelled or superseded catalogue updates from changing which merchants can be matched with Stash Pro

### Security

- Download the current recovery key or confirm you have saved it before starting an encrypted backup manually

### Notes

- Daily merchant report limits are 12 attempts per public IP address or 50 per verified Stash Pro instance
- Updated @hookform/resolvers to 7.0.12 for form validation and tailwind-merge to 3.7.3 for styling (#112)

# Stash v0.8.2

**This is the first public alpha of Stash. Keep an encrypted backup and its recovery key before upgrading an existing instance.**

### New

- Self-host Stash with Docker Compose and store your financial records in your own PostgreSQL database ([docs](https://docs.usestash.net/getting-started/install))
- Track accounts, transactions, recurring bills, savings goals and other assets and liabilities in one place
- See this month's spending, planned income, savings and upcoming paydays in the budget overview
- Create encrypted backups and restore your records from an archive using its recovery key ([docs](https://docs.usestash.net/features/backups))

### Notes

- Set the Stash image in Docker Compose to ghcr.io/bradleyhodges/stash:v0.8.2 to install this release
- Use ghcr.io/bradleyhodges/stash:alpha to follow the alpha channel
