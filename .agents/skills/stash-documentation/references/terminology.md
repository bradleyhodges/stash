# Terminology

Use one name for each concept throughout a page and its neighbouring pages. Read the current interface and source for the target release before adding a term or changing its meaning.

| Term | Use |
| --- | --- |
| Stash | The self-hosted personal finance app. Use “your Stash instance” when discussing a specific installation. |
| Stash Pro | Use the full name when introducing the product or describing an entitlement. State the verified requirement beside the step or option it affects. |
| Instance and container | An instance is the installation you use. A container runs a service in a Docker deployment. Identify which service or container a command affects. |
| Account | Qualify it as a bank account, Stash sign-in account or Stash Pro account when the context could mean more than one. |
| Budget item and scheduled payment | A budget item records planned income or an expense. A scheduled payment is one occurrence of that plan. Use “transaction” for an actual transaction record. |
| Bills calendar | Use this spelling for the navigation label and page name. Use “bills calendar” in ordinary prose. |
| Frequency | Use the UI option **Fortnightly** in a step and “every 14 days” when explaining its effect. Keep “twice monthly” distinct from “fortnightly” when describing schedules. |
| Backup archive and recovery key | An archive is the backup file. A recovery key is the matching key used to recover an encrypted archive. Name the separate files and any credentials required for the restore path you document. |
| Product key | Use “Stash Pro product key” when several keys are discussed. Use the exact label when pointing to a field. |

## Names and values

- Format visible controls in bold and copy the label and casing exactly. When useful, show a short path such as **Settings → Application → Backups**, after checking it in the target build.
- For an icon-only control, use its accessible name or tooltip if it has one, then describe where to find it. Name the badge or state in text even when a screenshot shows it.
- Put environment variables, commands, flags, file paths and literal values in code font. Define each placeholder where it appears and tell the reader what to substitute.
- Keep related concepts distinct in worked examples. For a bill, say whether an amount is per payment or a monthly average. For a backup, explain which archive and key belong together. For deployment, name the host, container or public origin as applicable.
