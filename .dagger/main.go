// ra-atr CI/CD pipeline powered by Dagger
//
// Checks, builds and serves the ra-atr frontend (SvelteKit, bun).

package main

import (
	"dagger/ra-atr/internal/dagger"
)

const (
	// bunImage is the frontend's toolchain, at the bun that frontend/package.json names (`packageManager`), as in
	// .docker/frontend.dockerfile: a bump moves all three. oxlint and rsvelte-fmt come from bun.lock.
	bunImage    = "oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4"
	frontendDir = "frontend"
)

type RaAtr struct{}

// frontendBase returns the bun container with the sources and the locked packages installed.
func (m *RaAtr) frontendBase(source *dagger.Directory) *dagger.Container {
	return dag.Container().
		From(bunImage).
		WithMountedCache("/root/.bun/install/cache", dag.CacheVolume("ra-atr-bun")).
		WithDirectory("/app", source.Directory(frontendDir), dagger.ContainerWithDirectoryOpts{
			// What was built or installed on the host stays there, and a developer's .env is no input.
			Exclude: []string{"**/node_modules", "**/.svelte-kit", "app/build", "app/static/ort", "app/static/pdf", "app/src-tauri/target", "**/.env", "**/.env.*"},
		}).
		// The linter and the check for unused code pass over what git ignores: node_modules, .svelte-kit.
		WithFile("/app/.gitignore", source.File(".gitignore")).
		WithWorkdir("/app").
		WithExec([]string{"bun", "install", "--frozen-lockfile"})
}
