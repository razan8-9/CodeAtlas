/**
 * generate-preview.mjs — render preview/app-preview.svg from the app's own
 * sample codebase, parser, graph, analysis, and layout code.
 * Run: node tools/generate-preview.mjs
 * This is an honest preview of the computed graph, not a screenshot.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFiles } from "../src/parser.js";
import { buildGraph } from "../src/graph.js";
import { analyzeGraph } from "../src/analysis.js";
import { computeLayout, nodeRadius } from "../src/layout.js";
import { SAMPLE_FILES } from "../src/sample.js";

const COLORS = { JavaScript: "#f2c94c", TypeScript: "#4c8dff", "C#": "#b07fe8", Other: "#9aa4b2" };
const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const graph = buildGraph(parseFiles(SAMPLE_FILES));
const analysis = analyzeGraph(graph);
const W = 1200;
const H = 760;
const graphBox = { x: 24, y: 128, w: 820, h: 600 };
const positions = computeLayout(graph.nodes, graph.edges, graphBox.w, graphBox.h);
const at = (id) => {
  const p = positions.get(id);
  return { x: graphBox.x + p.x, y: graphBox.y + p.y };
};

const edgesSvg = graph.edges.map((edge) => {
  const a = at(edge.from);
  const b = at(edge.to);
  const inCycle = analysis.inCycle.has(edge.from) && analysis.inCycle.has(edge.to);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const target = graph.nodes.find((n) => n.id === edge.to);
  const trim = nodeRadius(target.codeLines) + 4;
  const ex = b.x - Math.cos(angle) * trim;
  const ey = b.y - Math.sin(angle) * trim;
  const color = inCycle ? "#ff6b6b" : "#5b6b82";
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${color}" stroke-width="${inCycle ? 2.4 : 1.4}" opacity="0.85" marker-end="url(#arrow${inCycle ? "-cycle" : ""})"/>`;
}).join("\n  ");

const nodesSvg = graph.nodes.map((node) => {
  const p = at(node.id);
  const r = nodeRadius(node.codeLines);
  const score = analysis.metrics.get(node.id).hotspotScore;
  const cycleRing = analysis.inCycle.has(node.id)
    ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(r + 6).toFixed(1)}" fill="none" stroke="#ff6b6b" stroke-width="1.8" stroke-dasharray="5 4"/>`
    : "";
  return `${cycleRing}
  <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${COLORS[node.language]}" stroke="#0d1420" stroke-width="1.6"/>
  <text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0d1420">${score}</text>
  <text x="${p.x.toFixed(1)}" y="${(p.y + r + 17).toFixed(1)}" text-anchor="middle" font-size="12.5" fill="#e6edf7">${esc(node.name)}</text>`;
}).join("\n  ");

const stats = analysis.stats;
const hotspotRows = analysis.hotspots.slice(0, 6).map((h, i) => {
  const y = 268 + i * 34;
  return `<text x="884" y="${y}" font-size="13" fill="#e6edf7">${esc(h.name)}</text>
  <rect x="884" y="${y + 6}" width="180" height="7" rx="3.5" fill="#0d1420"/>
  <rect x="884" y="${y + 6}" width="${(180 * h.hotspotScore / 100).toFixed(0)}" height="7" rx="3.5" fill="#f2994c"/>
  <text x="1076" y="${y}" font-size="13" font-weight="700" fill="#e6edf7">${h.hotspotScore}</text>`;
}).join("\n  ");

const cycleText = analysis.cycles
  .map((c) => c.path.map((id) => id.split("/").pop()).join(" → "))
  .join("   ·   ");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#5b6b82"/>
    </marker>
    <marker id="arrow-cycle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#ff6b6b"/>
    </marker>
  </defs>
  <rect width="${W}" height="${H}" fill="#0d1420"/>
  <text x="24" y="48" font-size="32" font-weight="700" fill="#e6edf7">🗺️ CodeAtlas</text>
  <text x="24" y="78" font-size="16" fill="#93a4bc">App preview rendered from the built-in sample codebase (${stats.fileCount} files, ${stats.edgeCount} dependencies, ${stats.totalCodeLines} code lines)</text>
  <text x="24" y="104" font-size="13" fill="#93a4bc">Node size = code lines · number = hotspot score · dashed red ring = file in a dependency cycle · arrow A → B means A depends on B</text>

  <rect x="${graphBox.x}" y="${graphBox.y}" width="${graphBox.w}" height="${graphBox.h}" rx="14" fill="#0a101b" stroke="#263650"/>
  ${edgesSvg}
  ${nodesSvg}

  <rect x="864" y="128" width="312" height="600" rx="14" fill="#141e2e" stroke="#263650"/>
  <text x="884" y="168" font-size="15" font-weight="700" fill="#7dd3fc">ANALYSIS</text>
  <text x="884" y="198" font-size="14" fill="#e6edf7">${stats.fileCount} files · ${stats.totalFunctions} functions · ${stats.totalTypes} types</text>
  <text x="884" y="222" font-size="14" fill="#e6edf7">${stats.cycleCount} cycle · ${stats.unresolvedCount} external imports</text>
  <text x="884" y="252" font-size="13" font-weight="700" fill="#7dd3fc">🔥 COMPLEXITY HOTSPOTS</text>
  ${hotspotRows}
  <text x="884" y="512" font-size="13" font-weight="700" fill="#7dd3fc">DEPENDENCY CYCLES</text>
  <text x="884" y="540" font-size="14" fill="#ffb3b3">⚠ ${esc(cycleText)}</text>
  <text x="884" y="586" font-size="13" font-weight="700" fill="#7dd3fc">LEGEND</text>
  <circle cx="892" cy="612" r="7" fill="#f2c94c"/><text x="908" y="617" font-size="13" fill="#e6edf7">JavaScript</text>
  <circle cx="892" cy="640" r="7" fill="#4c8dff"/><text x="908" y="645" font-size="13" fill="#e6edf7">TypeScript</text>
  <circle cx="892" cy="668" r="7" fill="#b07fe8"/><text x="908" y="673" font-size="13" fill="#e6edf7">C#</text>
  <text x="884" y="706" font-size="12" fill="#93a4bc">Generated by tools/generate-preview.mjs</text>
</svg>
`;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "preview"), { recursive: true });
writeFileSync(join(root, "preview", "app-preview.svg"), svg);
console.log(
  `preview/app-preview.svg written: ${stats.fileCount} files, ${stats.edgeCount} edges, ` +
  `${stats.cycleCount} cycle(s): ${cycleText}`,
);
