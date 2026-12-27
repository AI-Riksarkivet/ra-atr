# Contributing to Lejonet HTR

## Getting Started

1. Fork the repository
2. Clone your fork
3. Fetch the tools with `mise install` ([mise](https://mise.jdx.dev/)), or install [Bun](https://bun.sh/) 1.4 yourself
4. Install dependencies: `make setup`
5. Create a feature branch: `git checkout -b feat/my-feature`

## Development Workflow

```bash
make quality   # Types, lint, format, unused code
make test      # Run tests
make dev       # Start dev server
```

## Commit Messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add new feature
fix: resolve bug
docs: update documentation
refactor: restructure code
test: add tests
chore: maintenance
```

## Pull Requests

1. Ensure `make quality` passes
2. Ensure `make test` passes
3. Update documentation if needed
4. Submit PR against `main` branch

## Code Style

- **TypeScript/Svelte**: Svelte 5 runes, linted by oxlint (`frontend/.oxlintrc.json`) and formatted by rsvelte-fmt
  (`frontend/.oxfmtrc.json`); `make fmt` formats in place
- **Copied source**: name where it is from in `THIRD_PARTY.md` or in a `PROVENANCE.md` beside it, with its licence
