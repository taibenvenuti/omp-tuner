# Tests — verify a user-visible outcome

## Inputs

Working: [tuner.test.mjs](tuner.test.mjs) and the affected part of [chat.ts](../chat.ts). Reference: [host.mjs](host.mjs) only for the OMP boundary. Use [material.json](material.json) for nested values or [swatch.png](swatch.png) for pixels. Do not load release dependencies or real user assets.

## Process and output

Add a case that distinguishes the bug from correct behavior. Drive a command, tool or host event and observe values, preview, input ownership or file integrity. Use the test clock for debouncing; do not sleep. The host double supplies OMP APIs, not the image transformation. Keep real Pillow in the image path.

## Check

From the repository root, run `npm test`. For UI changes, use an interactive OMP profile without another copy of this extension and launch `omp -e ./chat.ts`.

- Terminal: enter `/tune test/material.json`. Change the second value with the arrows, type a draft and confirm cursor keys edit it. Clear the draft, then press Esc and check that normal keys work again.
- Tern: enter `/tune test/swatch.png`. Drag saturation to zero and hold the pointer down. Confirm the linked image turns gray before release. Move back, release, and check the final value, Reset, then Done. A closed message must not follow later edits.

Report the actual surfaces checked. Passing the host double alone does not verify keyboard encoding or image display.
