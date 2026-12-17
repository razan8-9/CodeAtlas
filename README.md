# 🗺️ CodeAtlas — codebase visualizer

**Drop in source files, see how the codebase fits together.** CodeAtlas parses
JavaScript, TypeScript, and C# files entirely in your browser, builds their
dependency graph, and surfaces the things that are hard to see in a file tree:
what depends on what, which files are complexity hotspots, and where the
dependency cycles are.

![CodeAtlas app preview rendered from the built-in sample codebase](preview/app-preview.svg)

*App preview rendered from the built-in sample codebase by
`tools/generate-preview.mjs`, using the same parser, graph, analysis, and
layout code as the app itself.*

## Why I built it

Joining a new codebase usually starts with the same questions: Where does
execution start? What breaks if I change this file? Which files does
everything depend on? Is there a circular dependency hiding in here?
CodeAtlas answers those questions visually, with no setup and no uploading
code anywhere — parsing happens locally in the page.

## Features

- **Instant demo** — a built-in sample codebase (12 files: a small JS web app
  plus two C# Unity-style scripts) loads on first paint, including a
  deliberate `auth.js ↔ session.js` cycle so cycle detection has something
  real to report.
- **Bring your own code** — open files, drag & drop them onto the graph, or
  paste a file with its name. Supported: `.js`, `.mjs`, `.cjs`, `.jsx`,
  `.ts`, `.tsx`, `.cs`.
- **Interactive dependency graph** (canvas) — drag nodes, pan, scroll to
  zoom, click a node to inspect it; its dependencies and dependents are
  highlighted. Node size = code lines, colour = language, arrow A → B means
  "A depends on B".
- **File details** — language, lines, fan-in/fan-out, hotspot score, types,
  functions (with line numbers), imports, and clickable dependency lists.
- **🔥 Complexity hotspots** — files ranked by a transparent score combining
  code lines, function count, type count, and connections
  (fan-in + fan-out), normalised so the hottest file scores 100.
- **Cycle detection** — strongly connected components (Tarjan's algorithm)
  are reported with a concrete cycle path, e.g.
  `auth.js → session.js → auth.js`, and cycle members are ringed in red.
- **Search & filter** — by file path, class, or function name; by language;
  or "only files in a cycle".
- **Private by design** — no server, no uploads, no tracking. Files never
  leave the browser tab.

## Run it

No build step and no dependencies. Because the app uses ES modules, serve the
folder over HTTP rather than opening `index.html` as a `file://` URL:

```bash
npx serve .
# then open the printed URL (usually http://localhost:3000)
```

Any static file server works (`python3 -m http.server` too).

## Run the tests

The parser, graph builder, cycle detection, hotspot scoring, and layout are
pure modules with unit tests using Node's built-in test runner — zero
dependencies to install:

```bash
npm test        # node --test tests/*.test.js  (14 tests)
npm run preview # regenerate preview/app-preview.svg from the sample codebase
```

## Architecture

Clean separation between analysis (pure, testable, no DOM) and presentation:

```
index.html          page shell
src/
  parser.js         JS/TS/C# source -> imports/usings, types, functions, size
  graph.js          import resolution -> dependency graph (+ external imports)
  analysis.js       fan-in/out, hotspot score, Tarjan SCC cycle detection
  layout.js         deterministic force-directed layout (no Math.random)
  renderer.js       canvas rendering, pan/zoom/drag, hit-testing
  ui.js             stats / hotspots / cycles / details panels (HTML-escaped)
  sample.js         built-in demo codebase
  main.js           wiring: files -> parser -> graph -> analysis -> UI
  styles.css
tests/              node:test unit tests for parser, graph, analysis, layout
tools/
  generate-preview.mjs   renders the README preview from the sample data
```

Data flow is one-directional: `files → parseFiles → buildGraph →
analyzeGraph → renderer + panels`. The same modules run in the browser, in
the Node tests, and in the preview generator.

### How parsing and resolution work

- The parser is a deliberately lightweight, dependency-free extractor (not a
  full AST). It strips comments and string literals before looking for
  declarations, so commented-out code isn't counted.
- JS/TS: `import … from`, side-effect imports, re-exports, `require()`, and
  dynamic `import()`. C#: `using` directives (distinguished from
  `using (...)` statements), namespaces, classes/interfaces/structs/enums/
  records, and methods/constructors.
- Relative imports resolve against the importing file's folder, trying known
  extensions and `index.*` files. C# `using` directives resolve through
  declared namespaces and type names. Anything that doesn't resolve (e.g.
  `react`, `System`, `UnityEngine`) is reported as an external import rather
  than drawn as an edge.

## What this project demonstrates

- **Graph algorithms in practice** — Tarjan's SCC for cycle detection,
  fan-in/fan-out metrics, and a deterministic force-directed layout.
- **Parsing without a parser library** — comment/string-aware extraction
  across three languages, including the C# I use in Unity development.
- **Canvas interaction engineering** — camera pan/zoom around the cursor,
  node dragging, hover/selection hit-testing, HiDPI-aware rendering.
- **Testable architecture** — pure analysis modules separated from DOM and
  canvas code, covered by dependency-free unit tests.
- **Honest scope** — documented heuristics (the hotspot score formula is in
  `src/analysis.js`) and documented limits, below.

## Known limits

- Regex-based parsing can miss exotic syntax (e.g. computed dynamic imports,
  some C# method signatures, re-exported types) and doesn't resolve
  `tsconfig` path aliases or C# project references.
- Hotspot score is a triage heuristic, not a code-quality judgement.
- Very large codebases (thousands of files) will render, but the O(n²)
  layout is tuned for reading-sized graphs, not monorepos.

## Next steps

- `tsconfig` path-alias resolution and folder-level grouping for large repos.
- Export the graph as SVG/PNG from the UI, and a shareable JSON snapshot.
- Per-function call graph inside a selected file.
- Optional AST-based parser (e.g. Babel / Roslyn via WASM) behind the same
  `parser.js` interface.

## License

MIT — see [LICENSE](LICENSE).
