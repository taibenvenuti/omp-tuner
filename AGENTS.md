# omp-tuner — start here

This is a single-file Oh My Pi extension, not a standalone Tern plugin. Use the catalog below to pick one task. Read its linked contract, then only the inputs named there. Expand to another route only when a public behavior crosses that boundary.

| Task | First read |
| --- | --- |
| Install, use or explain the extension | [README](README.md) |
| Change tuning behavior or a host adapter | [Runtime map](CONTEXT.md) |
| Reproduce a failure or extend coverage | [Test contract](test/CONTEXT.md) |
| Change CI, versioning or distribution | [Release contract](.github/CONTEXT.md) |

Keep the distributed extension self-contained. Avoid importing test helpers or release dependencies into runtime code. Preserve preview-only behavior: never write back to the selected asset. Do not copy changes into a user's global extension folder as part of normal development.

Use the check in the relevant contract. Report what you exercised, which host you used, and any unverified behavior. Keep examples synthetic and free of private chat transcripts, credentials and workstation paths. Update the smallest relevant context page when a boundary changes; link to existing guidance rather than repeating it.
