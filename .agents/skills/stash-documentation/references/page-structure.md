# Page structure

Pick one primary reader need. Keep the page usable on its own by stating essential prerequisites and linking to detailed background or related tasks.

| Page type | Reader need | Stash example |
| --- | --- | --- |
| Tutorial | Learn by completing a first, guided task | Set up your first Stash instance |
| How-to guide | Complete a specific task with a known goal | Restore an encrypted backup |
| Reference | Look up a setting, value or limit | Docker Compose settings |
| Explanation | Understand how something works or why a result appears | How Stash schedules recurring budget items |

## Tutorial and how-to guide

- Open with the outcome. State the required starting state, permission, deployment or version where it affects the steps.
- Choose one supported path for a first-time tutorial. For a how-to, include alternatives only when the reader needs to choose. Name the conditions that govern that choice before the steps diverge.
- Use ordered steps for a sequence. Name where to act and what to enter, choose or run. Include intermediate results when they tell the reader whether they can continue.
- Show the controls a reader needs to recognise. Put a [control crop or contextual screenshot](screenshots.md) at the step where it helps. Spell out any draft, confirmation or save step that stands between making an edit and applying it.
- End with a verifiable result such as a calendar entry on the expected date, a completed job or a successful response. Link to recovery guidance when readers commonly get stuck.

## Reference

- Use consistent entries for names, accepted values, defaults, requirements and visible effects. Mark deployment-specific defaults by naming the deployment or template that sets them.
- Explain precedence when the same setting can come from an environment variable, a persisted setting or a provider. Cover the meaning of an empty or unset value when it differs from an explicit value.
- Say when a change takes effect and how to check it. For an API, include the supported inputs, outputs and errors relevant to the documented operation.
- Use tables for comparable fields. Follow the table with a tested example if readers commonly need to combine settings.

## Explanation

Start with the question a reader has while using Stash. Establish the inputs and the rule, follow them through one worked example, then show the exceptions that affect the result. Use examples to explain the difference between a monthly average, a dated occurrence and a recorded transaction when that distinction matters. Link to the task page where readers can apply the concept.

## Troubleshooting

Use troubleshooting as a symptom-led how-to. Title the page with what the reader sees. Put the quickest safe check first. For each cause, give a distinguishing observation, a targeted fix and a way to confirm recovery. Specify what evidence to collect if the checks fail, with sensitive details removed. Place the consequences of a reset, restore or other irreversible action before the step.
