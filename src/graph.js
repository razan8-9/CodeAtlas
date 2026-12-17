/**
 * graph.js — resolve parsed imports into a file dependency graph.
 *
 * Resolution rules (documented, deliberately simple):
 *  - Relative JS/TS specifiers (./ ../) resolve against the importing
 *    file's directory, trying known extensions and /index.* files.
 *  - Bare specifiers and C# usings resolve when they match a known file's
 *    base name, a declared C# namespace, or a declared type name.
 *  - Anything else is recorded as an external/unresolved import, not an edge.
 */

const EXTENSIONS = [".js", ".mjs", ".jsx", ".ts", ".tsx", ".cs"];

function dirname(path) {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

function joinPath(base, rel) {
  const parts = (base ? `${base}/${rel}` : rel).split("/");
  const out = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function stripExtension(path) {
  return path.replace(/\.(js|mjs|cjs|jsx|ts|tsx|cs)$/i, "");
}

function baseName(path) {
  return stripExtension(path.split("/").pop());
}

export function resolveImport(fromPath, specifier, index) {
  const { byPath, byBase, byNamespace, byType } = index;

  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const target = joinPath(dirname(fromPath), specifier);
    const candidates = [
      target,
      ...EXTENSIONS.map((ext) => target + ext),
      ...EXTENSIONS.map((ext) => `${target}/index${ext}`),
    ];
    for (const candidate of candidates) {
      if (byPath.has(candidate)) return byPath.get(candidate);
      if (byPath.has(stripExtension(candidate))) return byPath.get(stripExtension(candidate));
    }
    // Fall back to a unique base-name match (pasted files often lose folders).
    const matches = byBase.get(baseName(target)) ?? [];
    return matches.length === 1 ? matches[0] : null;
  }

  // C# using / bare specifier.
  if (byNamespace.has(specifier)) {
    const owner = byNamespace.get(specifier).find((p) => p !== fromPath);
    if (owner) return owner;
  }
  const last = specifier.split(/[./]/).filter(Boolean).pop();
  if (last && byType.has(last)) {
    const owner = byType.get(last).find((p) => p !== fromPath);
    if (owner) return owner;
  }
  const matches = (byBase.get(last) ?? []).filter((p) => p !== fromPath);
  return matches.length >= 1 ? matches[0] : null;
}

export function buildIndex(parsedFiles) {
  const byPath = new Map();
  const byBase = new Map();
  const byNamespace = new Map();
  const byType = new Map();
  const push = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    if (!map.get(key).includes(value)) map.get(key).push(value);
  };
  for (const file of parsedFiles) {
    byPath.set(file.path, file.path);
    byPath.set(stripExtension(file.path), file.path);
    push(byBase, baseName(file.path), file.path);
    for (const ns of file.namespaces) push(byNamespace, ns, file.path);
    for (const type of file.types) push(byType, type.name, file.path);
  }
  return { byPath, byBase, byNamespace, byType };
}

/**
 * @param {ReturnType<import('./parser.js').parseFile>[]} parsedFiles
 * @returns {{nodes: object[], edges: {from,to,kind,source}[],
 *            adjacency: Map<string,string[]>, unresolved: object[]}}
 */
export function buildGraph(parsedFiles) {
  const index = buildIndex(parsedFiles);
  const nodes = parsedFiles.map((file) => ({ ...file }));
  const edges = [];
  const seenEdges = new Set();
  const unresolved = [];
  const adjacency = new Map(nodes.map((n) => [n.id, []]));

  for (const file of parsedFiles) {
    for (const imp of file.imports) {
      const target = resolveImport(file.path, imp.source, index);
      if (!target) {
        unresolved.push({ from: file.id, source: imp.source, kind: imp.kind });
        continue;
      }
      const key = `${file.id}->${target}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      edges.push({ from: file.id, to: target, kind: imp.kind, source: imp.source });
      adjacency.get(file.id).push(target);
    }
  }
  for (const list of adjacency.values()) list.sort();
  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return { nodes, edges, adjacency, unresolved };
}
