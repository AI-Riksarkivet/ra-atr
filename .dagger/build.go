package main

import (
	"dagger/ra-atr/internal/dagger"
)

// BuildFrontend builds the frontend container from .docker/frontend.dockerfile.
func (m *RaAtr) BuildFrontend(
	source *dagger.Directory,
	// The commit that is built, which the app says beside its version: `git describe --always --dirty=+`.
	// +optional
	vcsRef string,
) *dagger.Container {
	options := dagger.DirectoryDockerBuildOpts{Dockerfile: ".docker/frontend.dockerfile"}
	// The client leaves out a value that is empty, and the engine refuses an argument without one.
	if vcsRef != "" {
		options.BuildArgs = []dagger.BuildArg{{Name: "VCS_REF", Value: vcsRef}}
	}
	return source.DockerBuild(options)
}

// BuildMcp builds the MCP server's container from .docker/mcp.dockerfile.
func (m *RaAtr) BuildMcp(source *dagger.Directory) *dagger.Container {
	return source.DockerBuild(dagger.DirectoryDockerBuildOpts{Dockerfile: ".docker/mcp.dockerfile"})
}
