# syntax=docker/dockerfile:1.11
# The MCP server, which reads scans for an assistant: one executable in an image with nothing else. The build context is
# the repository root.
#
#   docker run -p 3001:3001 -e RA_ATR_MODEL_SERVER=http://gpu:8000 -e RA_ATR_MCP_HOSTS=mcp.example.org ra-atr-mcp

# ── build: the locked packages, then the executable ───────────────────────────
# The bun that frontend/package.json names (`packageManager`), as in frontend.dockerfile and .dagger/main.go.
FROM oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e AS build
WORKDIR /app

# The manifests, the lock file and the patches first: a change to the sources alone keeps the installed packages.
COPY frontend/package.json frontend/bun.lock ./
COPY frontend/patches/ patches/
COPY frontend/app/package.json app/
COPY frontend/packages/document/package.json packages/document/
COPY frontend/packages/mcp/package.json packages/mcp/
COPY frontend/packages/page-viewer/package.json packages/page-viewer/
COPY frontend/packages/reading/package.json packages/reading/
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --ignore-scripts

COPY frontend/packages/ packages/
COPY frontend/tsconfig.base.json ./
RUN bun --cwd=packages/mcp run compile

# ── final: the executable, and the C library it needs ─────────────────────────
FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd AS final
COPY --link --from=build /app/packages/mcp/dist/ra-atr-mcp /usr/local/bin/ra-atr-mcp

EXPOSE 3001
ENTRYPOINT ["/usr/local/bin/ra-atr-mcp"]
CMD ["--http", "--host", "0.0.0.0"]
