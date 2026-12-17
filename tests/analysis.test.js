import test from "node:test";
import assert from "node:assert/strict";
import { parseFiles } from "../src/parser.js";
import { buildGraph } from "../src/graph.js";
import { analyzeGraph, findCycles } from "../src/analysis.js";
import { computeLayout } from "../src/layout.js";
import { SAMPLE_FILES } from "../src/sample.js";

function graphOf(files) {
  return buildGraph(parseFiles(files));
}

test("detects a two-file dependency cycle with a concrete path", () => {
  const graph = graphOf([
    { path: "a.js", content: 'import "./b.js";' },
    { path: "b.js", content: 'import "./a.js";' },
    { path: "c.js", content: 'import "./a.js";' },
  ]);
  const cycles = findCycles(graph);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].nodes, ["a.js", "b.js"]);
  assert.equal(cycles[0].path[0], cycles[0].path.at(-1), "path closes the loop");
});

test("detects self-imports and reports no cycles for a DAG", () => {
  const self = graphOf([{ path: "a.js", content: 'import "./a.js";' }]);
  assert.equal(findCycles(self).length, 1);

  const dag = graphOf([
    { path: "a.js", content: 'import "./b.js";' },
    { path: "b.js", content: 'import "./c.js";' },
    { path: "c.js", content: "export const c = 1;" },
  ]);
  assert.equal(findCycles(dag).length, 0);
});

test("computes fan-in/fan-out and normalises hotspot scores", () => {
  const graph = graphOf([
    { path: "hub.js", content: "export function a() {}\nexport function b() {}\n" },
    { path: "x.js", content: 'import "./hub.js";' },
    { path: "y.js", content: 'import "./hub.js";' },
  ]);
  const { metrics, hotspots, stats } = analyzeGraph(graph);
  assert.equal(metrics.get("hub.js").fanIn, 2);
  assert.equal(metrics.get("x.js").fanOut, 1);
  assert.equal(hotspots[0].id, "hub.js");
  assert.equal(hotspots[0].hotspotScore, 100);
  assert.equal(stats.fileCount, 3);
  assert.equal(stats.edgeCount, 2);
});

test("sample codebase: deliberate auth/session cycle is reported", () => {
  const { cycles, stats, hotspots } = analyzeGraph(graphOf(SAMPLE_FILES));
  assert.equal(stats.cycleCount, 1);
  assert.deepEqual(cycles[0].nodes, ["src/auth/auth.js", "src/auth/session.js"]);
  assert.ok(stats.totalFunctions > 15);
  assert.ok(hotspots[0].hotspotScore === 100);
});

test("layout is deterministic and stays in bounds", () => {
  const graph = graphOf(SAMPLE_FILES);
  const a = computeLayout(graph.nodes, graph.edges, 900, 620);
  const b = computeLayout(graph.nodes, graph.edges, 900, 620);
  for (const node of graph.nodes) {
    assert.deepEqual(a.get(node.id), b.get(node.id));
    const { x, y } = a.get(node.id);
    assert.ok(x >= 40 && x <= 860 && y >= 40 && y <= 580, `${node.id} in bounds`);
  }
});
