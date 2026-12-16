# Delivery — check and release the extension

## Inputs

Working: [CI workflow](workflows/ci.yml) and [semantic-release configuration](../.releaserc.json). Reference: [development scripts](../package.json). Only open [the lockfile](../package-lock.json) for dependency work. Do not load runtime internals for a workflow-only change.

## Process and output

Pull requests run the [test contract](../test/CONTEXT.md) without write access. Only a passing run on `main` can run the release job. Use a Conventional Commit subject for the final commit on `main`:

- `fix:` or `perf:` → patch
- `feat:` → minor
- `BREAKING CHANGE:` in the footer → major
- `docs:`, `test:` and `ci:` alone → no release

Git tags are the version source. The release job copies [chat.ts](../chat.ts) to the downloadable `omp-tuner.ts` and attaches it and [LICENSE](../LICENSE) to a GitHub Release. It does not publish to npm. Keep the write token limited to the publish step. Never run a live release from a pull request.

## Check

For dependency changes regenerate the lockfile with npm 11 and check installation in a fresh checkout. After publication inspect the [workflow](https://github.com/taibenvenuti/omp-tuner/actions/workflows/ci.yml), verify the tag points to the intended commit and compare the release asset's SHA-256 with that commit's source. If a tag exists but its release is missing, investigate the failed job before retrying; do not move a public tag.
