import test from "node:test";
import assert from "node:assert/strict";
import { parseFiles } from "../src/parser.js";
import { buildGraph } from "../src/graph.js";
import { SAMPLE_FILES } from "../src/sample.js";

test("resolves relative imports with and without extensions", () => {
  const graph = buildGraph(parseFiles([
    { path: "src/main.js", content: 'import "./util";\nimport { x } from "./lib/helper.js";' },
    { path: "src/util.ts", content: "export const u = 1;" },
    { path: "src/lib/helper.js", content: "export const x = 1;" },
  ]));
  assert.deepEqual(
    graph.edges.map((e) => `${e.from}->${e.to}`).sort(),
    ["src/main.js->src/lib/helper.js", "src/main.js->src/util.ts"],
  );
  assert.equal(graph.unresolved.length, 0);
});

test("records external imports as unresolved instead of edges", () => {
  const graph = buildGraph(parseFiles([
    { path: "a.js", content: 'import React from "react";' },
  ]));
  assert.equal(graph.edges.length, 0);
  assert.deepEqual(graph.unresolved.map((u) => u.source), ["react"]);
});

test("resolves C# usings through declared namespaces", () => {
  const graph = buildGraph(parseFiles([
    { path: "Core/Score.cs", content: "namespace Game.Core { public class ScoreService {} }" },
    { path: "Player/Player.cs", content: "using Game.Core;\nnamespace Game.Player { public class Player {} }" },
  ]));
  assert.deepEqual(
    graph.edges.map((e) => `${e.from}->${e.to}`),
    ["Player/Player.cs->Core/Score.cs"],
  );
});

test("sample codebase builds a connected graph", () => {
  const graph = buildGraph(parseFiles(SAMPLE_FILES));
  assert.equal(graph.nodes.length, SAMPLE_FILES.length);
  assert.ok(graph.edges.length >= 12, `expected >=12 edges, got ${graph.edges.length}`);
  // UnityEngine / System are external to the sample, so they stay unresolved.
  assert.ok(graph.unresolved.some((u) => u.source === "UnityEngine"));
});
