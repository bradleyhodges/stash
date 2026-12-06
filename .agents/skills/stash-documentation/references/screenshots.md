# Screenshots

Use real Stash screenshots to show readers what to click, tap, hover over or look for. Keep the label, location, action and any essential state in the text so the instructions also work with images hidden.

## Choose what to show

| Reader needs to recognise | Capture |
| --- | --- |
| A button, badge, chip, icon, tab, field or menu item | Use a tight crop beside its first actionable mention. Keep the complete control visible, including the icon, border or indicator that distinguishes it. |
| A hover, focus, selected, disabled, warning or success state | Capture that actual state and name what triggers it or what it means. If a hover action has a touch or keyboard equivalent, document the verified equivalent. |
| A control in a dense screen, related fields or a dialog the reader needs to recognise | Show the smallest region that gives orientation. Include its heading or nearby controls. One contextual screenshot can cover several steps in the same place. |

Reuse a matching image for the same control or state. A fresh capture is useful when a change in label, placement or appearance would make the old one misleading. If a current capture is unavailable, keep the verified text instructions and report the missing screenshot. Use captures from the running app or supplied screenshots you can match to the documented version and state.

## Capture

1. Run the Stash build that matches the target documentation. Use a disposable instance and synthetic financial data. Match the documented permissions, settings and entitlement to the scenario.
2. Use `playwright-cli` to follow the documented steps and confirm the labels and outcome. Take a snapshot to identify the control, then use `playwright-cli screenshot REF --filename=PATH` for a control or dialog crop. Check the captured pixels so focus, hover, menus and badges show the intended state.
3. Use a consistent viewport, zoom, theme and locale for related images. Take additional theme or mobile captures when the instructions or visible controls differ. Wait for the relevant state to finish loading before capture.
4. Inspect each image for sensitive content. Use fictional names, merchants and amounts from the outset. Keep real transactions, account details, emails, keys, hostnames, QR codes, browser chrome and notifications out of the frame.

## Place and maintain

- Save small reusable crops under `apps/docs/images/ui-elements/<area>/` and contextual shots under `apps/docs/images/screenshots/<area>/`. Use descriptive filenames and root-relative `/images/…` paths in MDX. The worked example mirrors those paths under `examples/images/`.
- Put a compact crop inline beside the control's bold text label. Use empty alt text when the crop duplicates that label. Put contextual images after the step they support, with alt text that describes the useful part of the screen and a caption if it adds context.
- Check the [Mintlify image patterns](mintlify-components.md#show-a-control-in-a-step) in the rendered page. Check image loading, text wrapping and legibility at wide and narrow widths. Check light and dark themes when they affect the screenshot's readability.
- Use the product diff to find affected screenshots when labels, positions or states change. Check all pages using a shared asset before replacing or removing it.
