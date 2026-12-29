# Contributing

How to work on ra-atr. [Architecture](../architecture/index.md) tells how it is built, and
[the backlog](https://github.com/AI-Riksarkivet/ra-atr/blob/main/BACKLOG.md) what is planned, in which order and why.

## Begin

1. Fork the repository and clone your fork.
2. Fetch the tools with `mise install`, and the packages and git hooks with `make setup`.
3. Work on a branch: `git checkout -b feat/my-feature`.
4. When `make quality test` passes, open a pull request against `main`.

## The Commands

```bash
mise install          # Fetch the tools, at the versions in mise.toml
make setup            # Install packages and git hooks
make dev              # Start the dev server
make fmt              # Format in place
make quality          # Types, lint, format, unused code
make test             # Run the unit tests
make test-browser     # Build the app and use it in the browsers
make docs-dev         # Show this documentation, and every change to it at once
make telemetry-check  # Send a visit through collector and dashboard (needs Docker)
```

`make` takes the tools that [mise](https://mise.jdx.dev/) has fetched. A command of your own gets them with
`mise exec -- <command>`, or in every shell once
[mise is activated](https://mise.jdx.dev/getting-started.html). Without mise, `make` takes the tools on your `PATH`.

The same checks run in CI on every pull request, and all but those in a browser run in a container with Dagger, which
needs Docker:

```bash
mise exec -- dagger call checks --source=.
```

Bun's version stands in `frontend/package.json`, `mise.toml`, both dockerfiles and `.dagger/main.go`, and Dagger's in
`mise.toml` and `dagger.json`. A test fails while they differ.

## Code

- **Svelte 5 with runes and strict TypeScript**, linted by oxlint (`frontend/.oxlintrc.json`) and formatted by rsvelte-fmt
  (`frontend/.oxfmtrc.json`).
- **Every text of the interface in English and Swedish**, in `frontend/app/src/lib/i18n.svelte.ts`. One that lacks either does
  not compile.
- **Copied source** is named in `THIRD_PARTY.md`, or in a `PROVENANCE.md` beside it, with its licence.
- **Unit tests** run with Svelte as the browser has it, so that effects run, but without a DOM: see
  `frontend/app/src/test-environment.ts`.

## Tests in a Browser

What a person does with the app is tested as a person does it: the files in `frontend/app/e2e` open pages, correct lines,
draw frames, compare, save and go through the tour. [Playwright](https://playwright.dev/) runs them in Chromium, with WebGPU
and without, in Firefox, and in WebKit, which is also what the desktop app shows its pages with on Linux and macOS. They need
neither a model nor a graphics card. A small server of their own stands in for the model.

```bash
(cd frontend/app && bunx playwright install --with-deps)  # Once: fetch the browsers
make test-browser                                         # All tests in all browsers
make test-browser ARGS="--project=firefox gallery"        # Those in e2e/gallery.spec.ts, in Firefox
```

With `APP=<address>` in front, an app is tried that runs already, such as a Space.

A test fails also when the browser finds a fault on the way, or when the app asks a site that it has no business with. On
GitHub, a run that failed has a report with a picture of each step under **Artifacts**.

## Documentation

A change that people see comes with its words and its picture in the guide, in the same pull request. The pages under
[Start Here](../start/index.md) are for people who are not technical: one step at a time, in plain words, with a picture of
what they have to find.

`make docs-pictures` takes the pictures from the app that `make dev` has started. Run it when the app looks different, and
look at what `git diff --stat docs/images` names before you commit it. One picture is taken with
`uv run tools/docs-pictures/take.py gallery`; without a name it takes all.

Some pictures need a graphics card, downloaded models or a model server. The script leaves them out and says what it needs:
see its `--help`. Two were taken by hand: `window` and `dashboard`.

The pictures show the example pages that come with the app, or pages of this documentation in print. Do not put other scans
into the repository. How an example page gets in is in `tools/sample-reading/README.md`.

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
