# Mintlify components and navigation

Read `apps/docs/AGENTS.md`, `apps/docs/docs.json` and a neighbouring page. Consult the Mintlify skill for supported syntax and props. Use plain Markdown for most content and choose a built-in component when it improves the reader's next action.

| Use | When it helps |
| --- | --- |
| Numbered list or `<Steps>` | Use a list for a short sequence. Use `<Steps>` when each stage needs a heading, code sample or verification of its own. |
| `<Tabs>` or `<CodeGroup>` | Use tabs for equivalent paths with different instructions, such as shell-specific setup. Use a code group when only the sample changes. Keep shared prerequisites and verification visible outside the choices. |
| `<Note>`, `<Tip>` or `<Warning>` | Use a note for optional context, a tip for a practical shortcut and a warning before a material consequence. Put required instructions in the main flow. |
| `<Card>` or `<Columns>` | Offer meaningful navigation choices on an overview. Give each card a distinct destination and a reason to choose it. |
| `<Accordion>` or `<Tooltip>` | Use an accordion for recoveries or optional details only some readers need. Use a tooltip for a short definition when the surrounding sentence still makes sense on its own. |
| Inline image or `<Frame>` | Put a small real control crop beside its label. Use a frame for a dialog, panel or other screenshot that needs its own space. |
| Snippet | Reuse shared content when it has the same meaning in every context and needs to stay in sync. Read each use in context after editing the snippet. |
| Mermaid diagram | Show a process or relationship that is difficult to follow in prose. Give the text equivalent and verify the diagram renders. |

## Page and link conventions

- Write `.mdx` under `apps/docs` with a specific `title` and `description`. Add `sidebarTitle` when the navigation needs a shorter label. Let frontmatter supply the page title, then start body sections at `##`.
- Add new site pages to the relevant group in `docs.json`. Keep existing URLs when reorganising. Add and test a redirect when moving a public path.
- Use root-relative internal links without `.mdx`, such as `/features/backups`. Check heading anchors in the rendered page, including links to headings you rename.
- Tag code fences with the actual language or shell. Keep commands copyable and use fenced `text` for output when the reader needs to compare it. Put supported alternatives in their own labelled blocks.
- Keep table headers specific and avoid tables for long procedures. Use the existing theme, built-in components and `apps/docs/images/` for page assets.

From the repository root, run `pnpm --filter docs test` to validate MDX and link resolution. Use `pnpm --filter docs dev` to preview changes. For altered components, inspect the page at a narrow viewport and check keyboard access when the component is interactive.

## Show a control in a step

Keep the instruction in text and place the crop next to the exact label. In Mintlify MDX, use a native `img` with `noZoom` for a compact inline crop that has no image control to tab to. Keep its width automatic and check that the label in the capture is legible next to the surrounding text.

```mdx
Select **Add new item** <img src="/images/ui-elements/budget/add-new-item.png" alt="" className="inline-block my-0 h-[1.6em] w-auto align-middle" noZoom /> to open **Add budget item**.
```

Wrap a larger screenshot in a [Mintlify frame](https://www.mintlify.com/docs/components/frames) after the step it supports. Give it descriptive alt text. See the [feature guide](../examples/feature-guide.mdx) for both patterns in a complete procedure.
