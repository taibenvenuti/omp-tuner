# omp-tuner

[![CI](https://github.com/taibenvenuti/omp-tuner/actions/workflows/ci.yml/badge.svg)](https://github.com/taibenvenuti/omp-tuner/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/taibenvenuti/omp-tuner)](https://github.com/taibenvenuti/omp-tuner/releases/latest)

Tune a texture or numeric JSON settings without leaving [Oh My Pi](https://github.com/can1357/oh-my-pi). Controls sit above the prompt. A linked message shows the current preview. **Done** posts the selected values to chat; it never edits the original file.

## Install

1. Start with interactive OMP (tested on 19.7.0). For images, put Python 3.11+ on `PATH` as `python` and run `python -m pip install Pillow`. JSON needs no Python.
2. Download [omp-tuner.ts](https://github.com/taibenvenuti/omp-tuner/releases/latest/download/omp-tuner.ts), review it and put it in `~/.omp/agent/extensions/`. Use only one copy. If you already have `tuner.ts`, update that file instead of installing a second one.
3. Restart OMP. No npm install or separate Tern plugin is required.

To try a checkout without installing globally, run `omp -e ./chat.ts` from its root and enter `/tune test/material.json`.

## Tune a value

Ask the agent: **“Let me tune saturation on textures/wood.png from 0 to 200 in steps of 5.”** Or use a command:

| Command | Result |
| --- | --- |
| `/tune textures/wood.png` | Saturation, brightness, contrast and hue |
| `/tune config.json` | First four numeric values, including nested fields and array entries |
| `/tune auto` | Open on a supported successful `write` or `codex_generate_image` result with a path, when no tuner is active |
| `/tune off` | Stop automatic opening for this session |
| `/tune close` | Dismiss without posting values |

**Tern:** drag a slider to preview changes before you release it, or use −/+ for fine adjustments. Previews start at most once every 100 ms. If rendering takes longer, the next preview uses the latest values. Older Tern versions without slider `input` events update on release. Use Reset to start over.

**Standalone terminal:** with an empty prompt, use ↑/↓ to select, ←/→ to adjust, Home to reset, Enter to accept, Esc to dismiss. Inline images depend on OMP's terminal graphics support; text values remain available without graphics.

Only regular files resolving inside the working directory are eligible. PNG, JPEG and WebP: up to 32 MiB and 33,554,432 pixels. Previews fit within 520 × 260 pixels. JSON: up to 1 MiB, with nonempty keys that contain no dots. JSON previews show values, not a running application's output.

## Agent tool

Call `tune` with a workspace path and optionally one to four controls. Numeric JSON keys use dot paths such as `material.roughness` or `layers.0.opacity`. Ranges must include the starting value.

```json
{"path":"textures/wood.png","controls":[{"key":"saturation","min":0,"max":200,"step":5}]}
```

Call `tune` with `{}` to read the current selection, or `null` as the result when closed. The tool opens controls immediately; it doesn't wait for Done. **Done** asks the agent to apply the accepted values to the real implementation and verify the result. It doesn't start a new agent turn or write files.

## Contributing

Use Node.js 24.10+ and Python with Pillow. Run `npm test` from the repository root. Tests exercise the extension against a small OMP host double and the real Pillow renderer. For live checks and release policy, follow the [contributor map](CONTEXT.md). Use Conventional Commits for pull request titles.

[MIT](LICENSE)
