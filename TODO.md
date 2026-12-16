# omp-tuner contributor TODO

These are proposals, not existing features. Pick one and describe how someone would use it in both Tern and standalone OMP. Start with the [runtime map](CONTEXT.md) and follow the [test guide](test/CONTEXT.md).

## Controls

- [ ] **Color pickers, toggles and dropdowns.** Start with one control type. Preserve the underlying JSON type through preview, reset and Done. Provide a keyboard alternative. Inspiration: [DialKit](https://github.com/joshpuckett/dialkit).
- [ ] **Visual parameter groups.** Group related controls under named sections, such as Lighting and Material. Keep the selected control visible during keyboard navigation. Inspiration: [Rueca](https://rueca.dev/).
- [ ] **Agent-defined controls.** Let the `tune` tool describe a control by label, type, initial value and constraints without adding a new adapter for each use case. Reject invalid definitions without closing the active preview. Inspiration: [pi-generative-ui](https://github.com/Michaelliv/pi-generative-ui).

## Preview and comparison

- [ ] **A/B comparison.** Capture two sets of values and switch between their previews without losing either. Done should report the selected version. Inspiration: [Visual Cook](https://github.com/ideel-1/visual-cook).
- [ ] **Saved presets.** Save a named selection on explicit request. When restoring it, flag missing controls and out-of-range values before changing the current selection.
- [ ] **Custom preview renderers.** Let agents pair controls with a renderer beyond texture filters and JSON text. Demonstrate with a motion curve or shader preview. Keep updates in the linked chat message, cancel stale renders and never execute arbitrary agent-supplied code by default. Inspiration: [Claude Playground](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/playground).
