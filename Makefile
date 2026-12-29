# ──────────────────────────────────────────────────────────────────────
#  ra-atr — Development commands
# ──────────────────────────────────────────────────────────────────────
.PHONY: setup dev build mcp desktop desktop-dev desktop-check desktop-trial desktop-icons deploy lint fmt quality test test-browser telemetry telemetry-check docs-dev docs-build docs-pictures claude-bootstrap clean help

# The tools of mise.toml, where mise is installed; else those on the PATH.
ifneq ($(shell command -v mise 2>/dev/null),)
export PATH := $(shell mise bin-paths 2>/dev/null | tr '\n' ':')$(PATH)
endif

## setup: install the frontend's packages and the git hooks
setup:
	bun --cwd=frontend install
	@# Both hook types: without --hook-type only pre-commit is written, and the commit-msg hooks never run.
	@command -v prek >/dev/null 2>&1 && prek install --hook-type pre-commit --hook-type commit-msg || echo "  (prek not on PATH: git hooks not installed)"

## dev: start frontend dev server
dev:
	bun --cwd=frontend run dev --port 5173

## build: production build
build:
	bun --cwd=frontend run build

## mcp: build the MCP server as one file: frontend/packages/mcp/dist/ra-atr-mcp
mcp:
	bun --cwd=frontend/packages/mcp run compile

## desktop: build the desktop app and its installer for this computer (needs Rust)
desktop:
	bun --cwd=frontend/app run desktop

## desktop-dev: start the desktop app on the dev server (needs Rust)
desktop-dev:
	bun --cwd=frontend/app run desktop:dev

## desktop-check: check the format of the desktop app's own code, lint it and test it (needs Rust)
desktop-check:
	cd frontend/app/src-tauri && cargo fmt --check
	cd frontend/app/src-tauri && cargo clippy --locked --all-targets -- --deny warnings
	cd frontend/app/src-tauri && cargo test --locked

## desktop-trial: build the desktop app with a server that drives its window, and try it on this computer (needs Rust)
DESKTOP_TRIAL := --features trial --config src-tauri/trial.conf.json
desktop-trial:
	bun --cwd=frontend/app run desktop -- $(if $(filter Darwin,$(shell uname)),--bundles app,--no-bundle) $(DESKTOP_TRIAL) -- --locked
	uv run tools/desktop-trial/trial.py $(ARGS)

## desktop-icons: make the desktop app's icons, and the one of the page's notifications, from frontend/app/src-tauri/app-icon.svg
desktop-icons:
	rm -rf frontend/app/src-tauri/target/icons
	cd frontend/app && bunx tauri icon src-tauri/app-icon.svg -o src-tauri/target/icons
	cd frontend/app/src-tauri && cp target/icons/32x32.png target/icons/128x128.png target/icons/128x128@2x.png target/icons/icon.icns target/icons/icon.ico icons/
	@# In a browser, the page's notifications show it.
	cp frontend/app/src-tauri/icons/128x128.png frontend/app/static/icon.png

## deploy: build and deploy to a static Space of Hugging Face, the public one or SPACE=you/yours
SPACE ?= Riksarkivet/ra-atr
deploy:
	VITE_DISABLE_BACKEND=true bun --cwd=frontend run build
	@# Everything of the build before this one; the Space's own README stays.
	find space -mindepth 1 -maxdepth 1 ! -name README.md -exec rm -rf {} +
	mkdir -p space/viewer space/search
	rsync -a --exclude='models' frontend/app/build/ space/
	@# A static Space serves only files: /viewer is viewer.html there, and /viewer/ the index of the folder.
	cp space/index.html space/search/index.html
	cp space/index.html space/search.html
	cp space/index.html space/viewer/index.html
	cp space/index.html space/viewer.html
	cp space/index.html space/200.html
	cp space/index.html space/404.html
	@# What versions before this one left on the Space is deleted: an old viewer.html would open the old app on a reload.
	hf upload $(SPACE) space . --type space --delete '*'
	@echo "Deployed to https://huggingface.co/spaces/$(SPACE)"

## lint: run oxlint
lint:
	bun --cwd=frontend run lint

## fmt: format the frontend in place
fmt:
	bun --cwd=frontend run fmt

## quality: types, lint, format and unused code
quality:
	bun --cwd=frontend run check
	bun --cwd=frontend run lint
	bun --cwd=frontend run fmt:check
	bun --cwd=frontend run knip

## test: run tests
test:
	bun --cwd=frontend run test

## test-browser: build the app and use it in Chromium, Firefox and WebKit (once before: cd frontend/app && bunx playwright install)
test-browser:
	bun --cwd=frontend/app run test:browser $(ARGS)

## telemetry: try what the app says of itself: the app on 8080, a collector, and Grafana on 3000 (needs Docker)
telemetry:
	docker compose -f telemetry/compose.yaml up --build

## telemetry-check: send a visit through all of that, and ask every panel of the dashboard for it
telemetry-check:
	docker compose -f telemetry/compose.yaml up --build --detach
	bun --cwd=frontend/app run test:telemetry; failed=$$?; \
		docker compose -f telemetry/compose.yaml down; exit $$failed

# The docs site's generator, at the version that the site was last looked at with. CI builds it with `make docs-build`.
ZENSICAL := uvx zensical@0.1.8

## docs-dev: serve documentation locally
docs-dev:
	$(ZENSICAL) serve

## docs-build: build documentation site
docs-build:
	$(ZENSICAL) build --strict

## docs-pictures: take the pictures in the docs anew, from the app that `make dev` has started
docs-pictures:
	uv run --with playwright==1.66.1 playwright install chromium
	uv run tools/docs-pictures/take.py

## claude-bootstrap: install the Claude Code plugins and skills this repository declares
claude-bootstrap:
	@command -v claude  >/dev/null 2>&1 || { echo "  !! claude CLI not found: install Claude Code first"; exit 1; }
	@command -v bunx    >/dev/null 2>&1 || { echo "  !! bunx not found: install bun first (https://bun.sh)"; exit 1; }
	@command -v python3 >/dev/null 2>&1 || { echo "  !! python3 not found"; exit 1; }
	@echo "==> Adding the marketplaces in .claude/settings.json..."
	@python3 -c 'import json; print("\n".join(v["source"]["repo"] for v in json.load(open(".claude/settings.json"))["extraKnownMarketplaces"].values()))' \
		| while read -r repo; do echo "    + $$repo"; claude plugin marketplace add "$$repo" </dev/null >/dev/null 2>&1 || echo "      (already added, or it failed: claude plugin marketplace list)"; done
	@echo "==> Installing the enabled plugins at project scope..."
	@python3 -c 'import json; print("\n".join(k for k,v in json.load(open(".claude/settings.json"))["enabledPlugins"].items() if v))' \
		| while read -r plugin; do echo "    + $$plugin"; claude plugin install "$$plugin" -s project </dev/null >/dev/null 2>&1 || echo "      (not installed: claude plugin install $$plugin -s project)"; done
	@echo "==> Done. The Bun skills in .claude/skills are part of the repository (skills-lock.json)."

## clean: remove caches and builds
clean:
	rm -rf frontend/app/.svelte-kit frontend/app/build frontend/app/node_modules/.vite

## help: show this help
help:
	@grep -E '^## ' $(MAKEFILE_LIST) | sed 's/^## /  make /' | sed 's/: /\t/'

.DEFAULT_GOAL := help
