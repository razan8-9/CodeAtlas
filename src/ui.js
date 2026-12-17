/**
 * ui.js — DOM rendering helpers for panels (stats, hotspots, cycles,
 * node details). All user-supplied text is escaped before insertion.
 */
export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderStats(el, stats) {
  const items = [
    ["Files", stats.fileCount],
    ["Code lines", stats.totalCodeLines],
    ["Dependencies", stats.edgeCount],
    ["Functions", stats.totalFunctions],
    ["Types", stats.totalTypes],
    ["Cycles", stats.cycleCount],
    ["External imports", stats.unresolvedCount],
  ];
  el.innerHTML = items
    .map(([label, value]) =>
      `<div class="stat"><strong>${value}</strong><span>${escapeHtml(label)}</span></div>`)
    .join("");
}

export function renderHotspots(el, hotspots, onPick) {
  el.innerHTML = "";
  if (hotspots.length === 0) {
    el.innerHTML = "<li class='muted'>No files yet.</li>";
    return;
  }
  for (const hotspot of hotspots.slice(0, 8)) {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "hotspot";
    button.innerHTML =
      `<span class="hotspot-name">${escapeHtml(hotspot.name)}</span>` +
      `<span class="bar"><span style="width:${hotspot.hotspotScore}%"></span></span>` +
      `<span class="hotspot-score">${hotspot.hotspotScore}</span>`;
    button.title = hotspot.path;
    button.addEventListener("click", () => onPick(hotspot.id));
    li.appendChild(button);
    el.appendChild(li);
  }
}

export function renderCycles(el, cycles, onPick) {
  el.innerHTML = "";
  if (cycles.length === 0) {
    el.innerHTML = "<p class='ok'>No dependency cycles found.</p>";
    return;
  }
  for (const cycle of cycles) {
    const p = document.createElement("p");
    p.className = "cycle";
    const label = cycle.path.map((id) => id.split("/").pop()).join(" → ");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cycle-link";
    button.textContent = label;
    button.title = cycle.path.join(" → ");
    button.addEventListener("click", () => onPick(cycle.nodes[0]));
    p.append("⚠ ", button);
    el.appendChild(p);
  }
}

function listOrNone(items, render) {
  if (!items || items.length === 0) return "<span class='muted'>none</span>";
  return `<ul class="detail-list">${items.map((item) => `<li>${render(item)}</li>`).join("")}</ul>`;
}

export function renderDetails(el, node, metric, graph, onPick) {
  if (!node) {
    el.innerHTML = "<p class='muted'>Click a node in the graph to inspect a file.</p>";
    return;
  }
  const dependencies = graph.edges.filter((e) => e.from === node.id).map((e) => e.to);
  const dependents = graph.edges.filter((e) => e.to === node.id).map((e) => e.from);
  const fileLink = (id) =>
    `<button type="button" class="file-link" data-file="${escapeHtml(id)}">${escapeHtml(id)}</button>`;

  el.innerHTML = `
    <h3>${escapeHtml(node.name)}</h3>
    <p class="muted path">${escapeHtml(node.path)}</p>
    <dl class="detail-grid">
      <div><dt>Language</dt><dd>${escapeHtml(node.language)}</dd></div>
      <div><dt>Lines</dt><dd>${node.lines} (${node.codeLines} code)</dd></div>
      <div><dt>Fan-out</dt><dd>${metric?.fanOut ?? 0}</dd></div>
      <div><dt>Fan-in</dt><dd>${metric?.fanIn ?? 0}</dd></div>
      <div><dt>Hotspot score</dt><dd>${metric?.hotspotScore ?? 0} / 100</dd></div>
    </dl>
    <h4>Types (${node.types.length})</h4>
    ${listOrNone(node.types, (t) => `${escapeHtml(t.kind)} <code>${escapeHtml(t.name)}</code> <span class="muted">line ${t.line}</span>`)}
    <h4>Functions (${node.functions.length})</h4>
    ${listOrNone(node.functions, (f) => `<code>${escapeHtml(f.name)}()</code> <span class="muted">${escapeHtml(f.kind)}, line ${f.line}</span>`)}
    <h4>Imports (${node.imports.length})</h4>
    ${listOrNone(node.imports, (i) => `<code>${escapeHtml(i.source)}</code> <span class="muted">${escapeHtml(i.kind)}, line ${i.line}</span>`)}
    <h4>Depends on (${dependencies.length})</h4>
    ${listOrNone(dependencies, fileLink)}
    <h4>Depended on by (${dependents.length})</h4>
    ${listOrNone(dependents, fileLink)}
  `;
  for (const button of el.querySelectorAll("[data-file]")) {
    button.addEventListener("click", () => onPick(button.dataset.file));
  }
}
