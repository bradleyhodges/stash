---
name: stash-documentation
description: Use when writing or reviewing Stash user guides, setup and upgrade instructions, feature explanations, configuration references, troubleshooting or screenshots in apps/docs, or checking docs affected by a Stash change.
---

# Stash documentation

Write for people using Stash to manage their finances and for operators running their own instance. Give each page a clear job. A reader should be able to recognise their situation, act on the instructions and tell whether they worked.

## Workflow

1. Read the applicable repository instructions, including `apps/docs/AGENTS.md`. Check `apps/docs/docs.json` and the closest existing pages for placement, terminology and links. For a product change, use the Git diff to find affected instructions, defaults, screenshots and navigation. Update the affected material in scope and use the existing page when it already answers the same question.
2. Identify the reader, their goal and the version or deployment the page covers. Pick the page type from the [page structure guide](references/page-structure.md). Infer routine choices from the task and existing docs, then draft directly. Ask when an unresolved choice would materially change the audience, scope or documented behaviour.
3. Trace each consequential claim to the target version of Stash. Follow the UI, validation, persistence and runtime code as far as needed to confirm what the reader experiences. Check deployment files for commands, environment variables and defaults. Use tests to confirm boundaries and failure cases. Label release-specific behaviour with the verified version and describe planned work only when the task calls for it.
4. Follow UI procedures in a disposable Stash instance with synthetic data when possible. Confirm exact labels, permissions, prerequisites, success states and relevant recovery paths. Capture the actual controls and states readers need to recognise using the [screenshot workflow](references/screenshots.md). Run shell and configuration examples in the shell and deployment they name. If runtime verification is unavailable, state what the source or tests establish and what remains untested.
5. Draft in Australian English using the [writing style](references/writing-style.md) and [terminology](references/terminology.md). Use the [Mintlify guidance](references/mintlify-components.md) for layout and navigation. Read the draft from the reader's starting point and check that each transition, action and result follows from the one before it. Resolve unsupported claims before publication.
6. Run `pnpm --filter docs test` from the repository root for site changes. Preview changed pages with `pnpm --filter docs dev` when rendering, navigation or media changes. Open changed links and check the rendered screenshots at narrow and wide widths. Report the checks you ran and any remaining verification gap.

## Related skills

Use Mintlify for platform syntax, components and validation, `technical-documentation` for editorial review and `playwright-cli` for verifying UI paths, checking rendered pages and taking screenshots. Use `documentation-writer` for Diátaxis and `writing-clearly-and-concisely` for the line edit. This skill supplies Stash's local conventions, including a direct drafting workflow and coverage for self-hosting operators.

## Worked examples

These MDX examples belong to the skill. Recheck their facts against the target version when adapting them for the site.

- [Feature guide](examples/feature-guide.mdx) for a procedure with real control crops, a dialog screenshot and a worked financial example. Its captures live in `examples/images/`.
- [Configuration reference](examples/configuration-reference.mdx) for defaults, precedence and a working Compose example.
- [Troubleshooting](examples/troubleshooting.mdx) for symptom-led diagnosis with a check after each change.
