# Fonts

Self-hosted typefaces the nightly redesign may use. All are licensed under the
SIL Open Font License 1.1, with no reserved font names; each family's license is
the `OFL-*.txt` beside it. The files are the unmodified Latin subsets published
by [Fontsource](https://fontsource.org):

| File | Package |
| --- | --- |
| `archivo.woff2` | `@fontsource-variable/archivo@5.3.1` (width and weight) |
| `big-shoulders.woff2` | `@fontsource-variable/big-shoulders@5.3.1` (weight) |
| `courier-prime-400.woff2`, `courier-prime-700.woff2` | `@fontsource/courier-prime@5.3.1` |
| `fraunces.woff2` | `@fontsource-variable/fraunces@5.3.2` (weight) |
| `jetbrains-mono.woff2` | `@fontsource-variable/jetbrains-mono@5.3.1` (weight) |
| `newsreader.woff2`, `newsreader-italic.woff2` | `@fontsource-variable/newsreader@5.3.1` (weight) |
| `vt323.woff2` | `@fontsource/vt323@5.3.1` |

To add one, drop the file and its license here and list it in
`orchestrator/src/fonts.ts`, which is what the model is shown.
