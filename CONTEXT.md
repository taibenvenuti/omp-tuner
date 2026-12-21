# Runtime map — change one behavior

## Inputs

Working source: [chat.ts](chat.ts). Reference: the [user contract](README.md). Pick the smallest row that fits; skip release tooling and generated files for runtime work.

| If the change concerns… | Start at | Check the boundary with |
| --- | --- | --- |
| Agent arguments, manual or automatic opening | `registerTool`, `registerCommand`, `tool_result` | `open` and `close` share one active selection |
| File safety or numeric paths | `open`, `numbers` | Validation precedes replacement of a working preview |
| Texture processing | `renderImage`, `draw` | PNG dimensions, alpha, cancellation and blob ownership |
| Tern or terminal controls | `nativeTspConnection`, `onTerminalInput` | Both feed `change`; `done` reports the latest selection |
| A stale preview | `registerMessageRenderer`, `change`, `flush`, `dispose` | Throttle Tern drags, debounce keyboard edits, and never publish a closed session's frame |

## Process and output

Follow the affected value from the input to the rendered message. Keep the two hosts on the same state and isolate any protocol workaround to its adapter. Deliver the change in `chat.ts` with a focused regression check. If a command or visible limit changes, update the README.

## Check

Follow the [test contract](test/CONTEXT.md). For packaging changes only, go to the [release contract](.github/CONTEXT.md) instead.
