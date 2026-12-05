# Screenshots

Show what helps a reader locate a control, recognise a state or interpret a result. Keep the action and expected outcome in the text so the page works without the image.

## Capture

1. Run the Stash build that matches the target documentation. Use a disposable instance and synthetic financial data. Match the documented permissions, settings and entitlement to the scenario.
2. Use `playwright-cli` to follow the documented steps and confirm the labels and outcome. Capture the smallest region that retains the reader's orientation, such as a dialog with its heading or a settings panel with its navigation visible.
3. Use a consistent viewport, zoom, theme and locale for related images. Take additional theme or mobile captures when the instructions or visible controls differ. Wait for the relevant state to finish loading before capture.
4. Inspect each image for sensitive content. Use fictional names, merchants and amounts from the outset. Keep real transactions, account details, emails, keys, hostnames, QR codes, browser chrome and notifications out of the frame.

## Place and maintain

- Save captures under `apps/docs/images/` using a descriptive topic and state in the filename. Match local organisation and use a root-relative asset path in the MDX.
- Put the image beside the step or explanation it supports. Write alt text for the information the image conveys, such as “Calendar and reminders settings with Show in the bills calendar selected”. Use a caption when it helps distinguish states or adds context.
- Check legibility and framing in the rendered docs at desktop and narrow widths. Check light and dark themes where background, contrast or theme-specific assets affect readability.
- Recapture after meaningful changes to labels, layout or workflow. Remove images that no longer help the reader, and check for other references before removing a shared asset.
