# Patches

bun applies each file here to the package it names at install (`patchedDependencies` in `frontend/package.json`). Both
are the workbench's (https://github.com/AI-Riksarkivet/workbench, `frontend/patches/`, commit
`38358526d3780f6ff619269a507ab3dc954c9515`), and the first has one change more, which is ours. Each changes the
package's published `dist`, and every change carries its reason in a comment beside it.

## `bits-ui@2.24.1.patch`

- **`date-range-field.svelte.js`**: a range with an end and no start still copies both into its fields.
- **`use-escape-layer.svelte.js`** and **`use-text-selection-layer.svelte.js`**: what a global listener reads of a
  layer is a plain value. A `$derived` read after the layer's subtree has closed raises Svelte's `derived_inert`
  warning.
- **`use-dismissable-layer.svelte.js`** and **`internal/events.js`**: a press outside a layer is judged by where its
  target was at the press. A press whose own click replaces its target had left the document by the time of the check,
  and the layer stayed open.
- **`menu.svelte.js`** (ours): a menu that fades out takes neither the focus nor a press, and opens no submenu. When an
  item opened a field, a pointer that moved on took the focus back from the field, and the field closed. A double click on
  an item did the same thing twice. And a submenu whose item the pointer came over flashed up beside the field. A press
  in a submenu is not outside its menu either: after a very short one the focus did not go back to the menu's button.

## `typegpu@0.12.12.patch`

- **`fnCore.js`**: a fragment's varyings are named as themselves, so that `in.<field>` raises no warning about an
  omitted external.

Take a patch out when the package's own release holds its change.
