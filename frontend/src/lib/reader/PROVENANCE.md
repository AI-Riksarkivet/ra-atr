# Where this folder comes from

The files here are the model-facing code of the page reader's upstream demo, taken from the repository
`Borg93/diffu2`, folder `demo/`, at commit `8f4686fca9b2f2e0423f2da04314d1eae4c4b721` (15 December 2026). They read a page with the
model `Gabriel/diffu-nemotron-parse-htr` on onnxruntime-web 1.31.1.

**Licence.** The upstream repository carries no licence file. That this code may be published with ra-atr
(Apache-2.0) was checked by ra-atr's owner, who confirmed it on 15 December 2026; the branch was published
after that. A licence file upstream would replace this note.

ra-atr's own code for the reader (state, start screen, documents, exports) lives outside this folder. Nothing
here is formatted by Prettier (`frontend/.prettierignore`), and ESLint's `no-useless-assignment` is off for it
(`frontend/eslint.config.js`), so that a later upstream change can be diffed in.

## Unchanged

Byte for byte upstream's `demo/src/lib/reader/<name>`:

| File | What it is |
|---|---|
| `answer.ts` | the raw answer split into blocks (class, box, text), also while it streams |
| `preprocess.ts` | the processor's resize and normalisation, the position weights |
| `runner.ts` | the graphs and the decoding loop under the published rule |
| `draft.ts` | draft-and-verify decoding |
| `fast-decode.ts` | a faster tokenizer decode |
| `half.ts` | float16 to float32 |
| `selfcheck.ts` | the probe's judgement and the ladder that picks the pack |
| `download.ts` | parallel range downloads, files kept in the browser (OPFS folder `htr-packs`) |
| `gpu-kind.ts` | the WebGPU adapter in words |
| `speed.ts` | is this GPU too slow for a full-size page |

And `frontend/static/selfcheck/` (`probe.json`, `probe_f16.onnx`, `probe_f32.onnx`, `expected.bin`): upstream's
`demo/static/selfcheck/`, byte for byte.

## Trimmed

| File | Cut from upstream's |
|---|---|
| `types.ts` | the profiler's request and result (`profile`), the start-up report (`startup`), the `log` message, the options `verbose` and `programs`, the `pixelHash` option and report field, the read result's `programs`, `MENU_PACKS` |
| `reader.worker.ts` | the profiler (`profileGraph`, `profile`, the record of how each session was made), the start-up recorder and every phase it timed, GPU-program counting, forwarding of the runtime's log, the pixel hash |
| `reader.svelte.ts` | `profile` and `log` |

Kept in the worker: the console tap that reads where the runtime placed each node (the self-check counts a probe
whose attention ran on the CPU as failed), the self-check and its ladder, pack and backend choice `auto`, the
draft path, the warm-up, the speed measurement, reads with streaming, cancel, `PageTooLarge`. The options ra-atr
does not set (`cpuGraphs`, `threads`, `bufferLimit`, `matmulFp32Accumulation`, `subgroups`, `validationMode`,
`selfcheckFresh`, `warmup`, `draft`, `authQuery`) are left in place.

Not taken: `startup.ts`, `profile.ts`, every `.svelte` file, `desk/`, `webnn/`, `offer.ts`, `i18n.svelte.ts`,
`riksarkivet.ts`, `export.ts`, the end-to-end scripts and the example pages.

## Tests

`draft.test.ts`, `gpu-kind.test.ts`, `half.test.ts`, `selfcheck.test.ts` and `speed.test.ts` are upstream's
`demo/test/<name>`, moved from `bun test` to vitest (the import of the test functions, the paths). Two parts are
left out: in `selfcheck.test.ts` the probe graph run on `onnxruntime-node` (ra-atr does not install that
package), and in `half.test.ts` the check against a weight file on the upstream author's machine.

## Taking a newer upstream

Copy the unchanged files again, compare `types.ts`, `reader.worker.ts` and `reader.svelte.ts` with upstream's by
hand, update the commit above, and move the pinned model revision together with the packs table in `types.ts`
(it hard-codes file sizes).
