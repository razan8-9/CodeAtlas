/**
 * analysis.js — fan-in/fan-out, complexity hotspots, and cycle detection.
 * Pure functions over the graph built by graph.js; no DOM access.
 */

/** Tarjan's strongly-connected-components algorithm. */
export function stronglyConnectedComponents(adjacency) {
  const index = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const components = [];
  let counter = 0;

  function visit(v) {
    index.set(v, counter);
    lowlink.set(v, counter);
    counter += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adjacency.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), index.get(w)));
      }
    }
    if (lowlink.get(v) === index.get(v)) {
      const component = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      components.push(component.sort());
    }
  }

  for (const v of [...adjacency.keys()].sort()) {
    if (!index.has(v)) visit(v);
  }
  return components;
}

/** Find one concrete cycle path inside a component, e.g. [a, b, a]. */
function cyclePath(component, adjacency) {
  const inComponent = new Set(component);
  const start = component[0];
  const path = [start];
  const visited = new Set([start]);

  function dfs(node) {
    for (const next of adjacency.get(node) ?? []) {
      if (!inComponent.has(next)) continue;
      if (next === start) return [...path, start];
      if (!visited.has(next)) {
        visited.add(next);
        path.push(next);
        const found = dfs(next);
        if (found) return found;
        path.pop();
      }
    }
    return null;
  }
  return dfs(start) ?? [...component, component[0]];
}

/**
 * Report dependency cycles: every SCC with >1 node, plus self-imports.
 * @returns {{nodes: string[], path: string[]}[]}
 */
export function findCycles(graph) {
  const cycles = [];
  for (const component of stronglyConnectedComponents(graph.adjacency)) {
    if (component.length > 1) {
      cycles.push({ nodes: component, path: cyclePath(component, graph.adjacency) });
    } else if ((graph.adjacency.get(component[0]) ?? []).includes(component[0])) {
      cycles.push({ nodes: component, path: [component[0], component[0]] });
    }
  }
  return cycles.sort((a, b) => a.nodes[0].localeCompare(b.nodes[0]));
}

/**
 * Per-node metrics + hotspot score.
 * Score is a transparent heuristic, not a quality judgement:
 *   size (code lines) + 8 per function + 12 per type + 6 per connection,
 * normalised so the hottest file scores 100.
 */
export function analyzeGraph(graph) {
  const fanIn = new Map(graph.nodes.map((n) => [n.id, 0]));
  const fanOut = new Map(graph.nodes.map((n) => [n.id, 0]));
  for (const edge of graph.edges) {
    fanOut.set(edge.from, (fanOut.get(edge.from) ?? 0) + 1);
    fanIn.set(edge.to, (fanIn.get(edge.to) ?? 0) + 1);
  }

  const raw = graph.nodes.map((node) => {
    const connections = (fanIn.get(node.id) ?? 0) + (fanOut.get(node.id) ?? 0);
    const score =
      node.codeLines + node.functions.length * 8 + node.types.length * 12 + connections * 6;
    return { node, fanIn: fanIn.get(node.id) ?? 0, fanOut: fanOut.get(node.id) ?? 0, rawScore: score };
  });
  const max = Math.max(1, ...raw.map((r) => r.rawScore));

  const metrics = new Map(
    raw.map((r) => [
      r.node.id,
      {
        id: r.node.id,
        fanIn: r.fanIn,
        fanOut: r.fanOut,
        hotspotScore: Math.round((r.rawScore / max) * 100),
      },
    ]),
  );

  const hotspots = [...raw]
    .sort((a, b) => b.rawScore - a.rawScore)
    .map((r) => ({ ...metrics.get(r.node.id), name: r.node.name, path: r.node.path }));

  const cycles = findCycles(graph);
  const inCycle = new Set(cycles.flatMap((c) => c.nodes));

  const stats = {
    fileCount: graph.nodes.length,
    edgeCount: graph.edges.length,
    totalLines: graph.nodes.reduce((sum, n) => sum + n.lines, 0),
    totalCodeLines: graph.nodes.reduce((sum, n) => sum + n.codeLines, 0),
    totalFunctions: graph.nodes.reduce((sum, n) => sum + n.functions.length, 0),
    totalTypes: graph.nodes.reduce((sum, n) => sum + n.types.length, 0),
    cycleCount: cycles.length,
    unresolvedCount: graph.unresolved.length,
    languages: [...new Set(graph.nodes.map((n) => n.language))].sort(),
  };

  return { metrics, hotspots, cycles, inCycle, stats };
}
