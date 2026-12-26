package main

import (
	"context"

	"dagger/ra-atr/internal/dagger"
)

// Checks runs the frontend's checks: types, unit tests, lint, format, unused code. Every one runs, and the call
// fails if any of them failed.
func (m *RaAtr) Checks(ctx context.Context, source *dagger.Directory) (string, error) {
	return m.frontendBase(source).
		WithExec([]string{"sh", "-c", `rc=0
for task in check test lint fmt:check knip; do
  echo "== bun run $task"
  bun run "$task" || { echo "!! $task failed"; rc=1; }
done
exit $rc`}).
		Stdout(ctx)
}
