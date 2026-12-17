/**
 * main.js — application wiring.
 * Data flow: files -> parser.js -> graph.js -> analysis.js
 *            -> renderer.js (canvas) + ui.js (panels).
 * Everything runs locally in the browser; no file leaves the page.
 */
import { parseFiles } from "./parser.js";
import { buildGraph } from "./graph.js";
import { analyzeGraph } from "./analysis.js";
import { GraphRenderer } from "./renderer.js";
import { renderStats, renderHotspots, renderCycles, renderDetails } from "./ui.js";
import { SAMPLE_FILES } from "./sample.js";

const $ = (id) => document.getElementById(id);

const state = {
  files: [],        // [{path, content}]
  graph: null,
  analysis: null,
  selectedId: null,
};

const renderer = new GraphRenderer($("graph"), {
  onSelect: (id) => selectNode(id),
});

function selectNode(id) {
  state.selectedId = id;
  renderer.select(id);
  const node = state.graph?.nodes.find((n) => n.id === id) ?? null;
  renderDetails(
    $("details"), node,
    id ? state.analysis?.metrics.get(id) : null,
    state.graph ?? { edges: [] },
    selectNode,
  );
}

function rebuild() {
  const parsed = parseFiles(state.files);
  state.graph = buildGraph(parsed);
  state.analysis = analyzeGraph(state.graph);
  renderer.setGraph(
    state.graph.nodes, state.graph.edges,
    state.analysis.metrics, state.analysis.inCycle,
  );
  renderStats($("stats"), state.analysis.stats);
  renderHotspots($("hotspots"), state.analysis.hotspots, selectNode);
  renderCycles($("cycles"), state.analysis.cycles, selectNode);
  $("source-label").textContent =
    `${state.files.length} file(s) loaded — analysis runs locally, nothing is uploaded.`;
  applyFilter();
  selectNode(
    state.selectedId && state.graph.nodes.some((n) => n.id === state.selectedId)
      ? state.selectedId
      : null,
  );
}

function setFiles(files, { append = false } = {}) {
  if (append) {
    const byPath = new Map(state.files.map((f) => [f.path, f]));
    for (const file of files) byPath.set(file.path, file);
    state.files = [...byPath.values()];
  } else {
    state.files = files;
    state.selectedId = null;
  }
  rebuild();
}

function applyFilter() {
  if (!state.graph) return;
  const query = $("search").value.trim().toLowerCase();
  const language = $("language-filter").value;
  const onlyCycles = $("cycle-filter").checked;
  if (!query && language === "all" && !onlyCycles) {
    renderer.setVisible(null);
    $("filter-count").textContent = "";
    return;
  }
  const visible = new Set(
    state.graph.nodes
      .filter((node) => {
        if (language !== "all" && node.language !== language) return false;
        if (onlyCycles && !state.analysis.inCycle.has(node.id)) return false;
        if (!query) return true;
        const haystack = [
          node.path, node.language,
          ...node.types.map((t) => t.name),
          ...node.functions.map((f) => f.name),
        ].join(" ").toLowerCase();
        return haystack.includes(query);
      })
      .map((node) => node.id),
  );
  renderer.setVisible(visible);
  $("filter-count").textContent = `${visible.size} of ${state.graph.nodes.length} files match`;
}

async function readBrowserFiles(fileList) {
  const files = [];
  for (const file of fileList) {
    if (!/\.(js|mjs|cjs|jsx|ts|tsx|cs)$/i.test(file.name)) continue;
    files.push({
      path: file.webkitRelativePath || file.name,
      content: await file.text(),
    });
  }
  return files;
}

// --- Controls -------------------------------------------------------------
$("load-sample").addEventListener("click", () => setFiles(structuredClone(SAMPLE_FILES)));
$("clear").addEventListener("click", () => setFiles([]));
$("file-input").addEventListener("change", async (event) => {
  const files = await readBrowserFiles(event.target.files);
  if (files.length) setFiles(files, { append: state.files.length > 0 });
  event.target.value = "";
});
$("add-paste").addEventListener("click", () => {
  const path = $("paste-name").value.trim() || "pasted.js";
  const content = $("paste-code").value;
  if (!content.trim()) return;
  setFiles([{ path, content }], { append: true });
  $("paste-code").value = "";
});
$("search").addEventListener("input", applyFilter);
$("language-filter").addEventListener("change", applyFilter);
$("cycle-filter").addEventListener("change", applyFilter);
$("zoom-in").addEventListener("click", () => renderer.zoomBy(1.2));
$("zoom-out").addEventListener("click", () => renderer.zoomBy(0.85));
$("reset-view").addEventListener("click", () => renderer.resetView());
$("relayout").addEventListener("click", () => renderer.relayout());
window.addEventListener("resize", () => renderer.resize());

// Drag & drop anywhere on the graph panel.
const dropZone = $("drop-zone");
for (const eventName of ["dragenter", "dragover"]) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  });
}
dropZone.addEventListener("drop", async (event) => {
  const files = await readBrowserFiles(event.dataTransfer.files);
  if (files.length) setFiles(files, { append: state.files.length > 0 });
});

// Demo instantly: load the built-in sample codebase on first paint.
setFiles(structuredClone(SAMPLE_FILES));
