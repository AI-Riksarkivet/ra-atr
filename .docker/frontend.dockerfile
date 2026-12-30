# syntax=docker/dockerfile:1.11
# The site as static files behind nginx. The build context is the repository root.

# ── build: the locked packages, then the site ─────────────────────────────────
# The bun that frontend/package.json names (`packageManager`), as in .dagger/main.go: a bump moves all three.
# The site is the same files for every processor: it is built once, on the computer that builds.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e AS build
WORKDIR /app

# The manifests, the lock file and the patches first: a change to the sources alone keeps the installed packages.
COPY frontend/package.json frontend/bun.lock ./
COPY frontend/patches/ patches/
COPY frontend/app/package.json app/
COPY frontend/packages/document/package.json packages/document/
COPY frontend/packages/page-viewer/package.json packages/page-viewer/
COPY frontend/packages/reading/package.json packages/reading/
# --ignore-scripts: `prepare` runs `svelte-kit sync`, which needs the sources; the build does that itself.
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --ignore-scripts

COPY frontend/ ./
# The site says under which terms it is itself (frontend/app/scripts/licences.ts).
COPY LICENSE THIRD_PARTY.md /
ARG VITE_DISABLE_BACKEND=true
# The commit that is built, which the app says beside its version: the build context has no repository to ask.
# docker build --build-arg VCS_REF=$(git describe --always --dirty=+) …
ARG VCS_REF=
RUN bun run build
# The page's content security policy, as the header that the server sends with every file.
RUN bun app/scripts/policy-header.ts app/build/index.html > policy.conf

# ── final: nginx with the built site ──────────────────────────────────────────
FROM nginx:alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8 AS final
# Nothing here needs root: the server's process number and what it sets aside go to /tmp, the only place it writes to.
# As nginx's own image without root does it: https://github.com/nginx/docker-nginx-unprivileged
RUN sed -i \
      -e '/^user /d' \
      -e 's,^pid .*,pid /tmp/nginx.pid;,' \
      -e '/^http {/a client_body_temp_path /tmp/client; proxy_temp_path /tmp/proxy; fastcgi_temp_path /tmp/fastcgi; uwsgi_temp_path /tmp/uwsgi; scgi_temp_path /tmp/scgi;' \
      /etc/nginx/nginx.conf
COPY .docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 .docker/telemetry.sh /docker-entrypoint.d/50-telemetry.sh
COPY --from=build /app/policy.conf /etc/nginx/ra-atr/policy.conf
COPY --link --from=build /app/app/build /usr/share/nginx/html

# The base image's user "nginx". As a number, which Kubernetes can tell from root's.
USER 101
EXPOSE 80
