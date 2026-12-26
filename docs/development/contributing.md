# Contributing

See [CONTRIBUTING.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/.github/CONTRIBUTING.md) for guidelines.

## Development Workflow

```bash
make setup            # Install packages and git hooks
make dev              # Start the dev server
make fmt              # Format in place
make quality          # Types, lint, format, unused code
make test             # Run the unit tests
make telemetry-check  # Send a visit through collector and dashboard (needs Docker)
```

The same checks run in a container with `dagger call checks --source=.`, and in CI on every pull request.

The app's tests run with Svelte as the browser has it, so that effects run, but without a DOM: see
`frontend/app/src/test-environment.ts`. What needs a browser is looked at in one.

## Pictures in the Documentation

`make docs-pictures` takes them from the app that `make dev` has started. Run it when the app looks different, and look at
what `git diff --stat docs/images` names before you commit it. One picture is taken with
`uv run tools/docs-pictures/take.py gallery`; without a name it takes all.

Some pictures need a graphics card, downloaded models or a model server. The script leaves them out and says what it needs:
see its `--help`. Three were taken by hand: `chat`, `window` and `dashboard`.

Every picture shows the example pages that come with the app. Do not put other scans into the repository.

## Commit Messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` — New feature
- `fix:` — Bug fix
- `docs:` — Documentation
- `refactor:` — Code restructure
- `test:` — Tests
- `chore:` — Maintenance
- `perf:` — Performance
- `ci:` — CI/CD
- `build:` — Build system and dependencies
- `revert:` — Revert of an earlier commit

## Git Hooks

The hooks are in `prek.toml` and run with [prek](https://prek.j178.dev/). `make setup` installs them, or:

```bash
prek install --hook-type pre-commit --hook-type commit-msg
```

On commit they check:

- Trailing whitespace, final newlines, YAML and TOML syntax, large files, merge markers
- The frontend's format, lint and types, when a file under `frontend/` changed
- The commit message: a Conventional Commit without a co-author line for Claude
