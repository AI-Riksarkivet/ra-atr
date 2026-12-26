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
