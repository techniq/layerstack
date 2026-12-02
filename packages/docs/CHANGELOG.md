# @layerstack/docs

## 1.0.0-next.12

### Minor Changes

- feat: Record each example's rendered height in the screenshot index, and add it to the example catalog with `generate-catalog --screenshots <dir>`, so a page can hold an example's space before it renders ([#31](https://github.com/techniq/layerstack/pull/31))

## 1.0.0-next.11

### Patch Changes

- Updated dependencies [[`ca91b68`](https://github.com/techniq/layerstack/commit/ca91b686d52164a0c8224983d91506fe63b60383)]:
  - @layerstack/utils@2.0.0-next.20
  - @layerstack/tailwind@2.0.0-next.24

## 1.0.0-next.10

### Patch Changes

- fix: Component APIs list props from types imported from other files (ex. `DataDrivenStyleProps`), as inherited when declared for another component, each prop once with its own declaration and description ([#119](https://github.com/techniq/layerstack/pull/119))

## 1.0.0-next.9

### Minor Changes

- feat: Component APIs list the props another component's Props contribute (ex. `Omit<Without<CircleProps, ...>>`), each with `inheritedFrom`, resolving imports and the `$lib` alias; `llms` API tables name them after a component's own ([#117](https://github.com/techniq/layerstack/pull/117))

## 1.0.0-next.8

### Patch Changes

- fix: Skip `*.webgl.svelte` layer variants (as `*.svg.svelte`, `*.canvas.svelte`, and `*.html.svelte` are) when generating component APIs and example catalogs ([#115](https://github.com/techniq/layerstack/pull/115))

## 1.0.0-next.7

### Patch Changes

- fix(generate-screenshots): Capture examples in nested component folders (ex. `webgl/Points`), emulate reduced motion, and recover from a failed example without failing the rest ([#113](https://github.com/techniq/layerstack/pull/113))

## 1.0.0-next.6

### Patch Changes

- feat(generate-catalog): Add per-example `createdAt` / `updatedAt` from git history ([#111](https://github.com/techniq/layerstack/pull/111))

## 1.0.0-next.5

### Patch Changes

- Updated dependencies [[`f039759`](https://github.com/techniq/layerstack/commit/f039759eca12df0588ea7d3c7625fed780307b2c), [`f039759`](https://github.com/techniq/layerstack/commit/f039759eca12df0588ea7d3c7625fed780307b2c), [`f039759`](https://github.com/techniq/layerstack/commit/f039759eca12df0588ea7d3c7625fed780307b2c)]:
  - @layerstack/utils@2.0.0-next.19
  - @layerstack/tailwind@2.0.0-next.23

## 1.0.0-next.4

### Patch Changes

- feat(docs): Support passing explicit `components` as frontmatter for multi-component docs (ex. LayerChart's Tooltip.\*) ([#31](https://github.com/techniq/layerstack/pull/31))

## 1.0.0-next.3

### Patch Changes

- fix: Restore `view-transition-name` on `ExampleLink` so example screenshots morph into their detail view. ([#31](https://github.com/techniq/layerstack/pull/31))

## 1.0.0-next.2

### Patch Changes

- fix(search): Lazy-load `flexsearch` inside `initSearch()` so the CommonJS dependency (which `require`s `worker_threads`) is no longer statically pulled into SSR. Previously importing the data-only `buildSearchEntries` helper dragged `flexsearch` into server bundles; under Vite 8 / Rolldown this surfaced as an eager `createRequire(import.meta.url)` that crashes on Cloudflare Workers (`import.meta.url` is `undefined`). ([#31](https://github.com/techniq/layerstack/pull/31))

## 1.0.0-next.1

### Patch Changes

- fix: Resolve `@layerstack/*` workspace dependencies to their published versions in the released package ([#31](https://github.com/techniq/layerstack/pull/31))

## 1.0.0-next.0

### Major Changes

- feat: Add `@layerstack/docs` — reusable documentation framework and tooling for LayerStack projects ([#100](https://github.com/techniq/layerstack/pull/100))
