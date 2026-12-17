/**
 * renderer.js — canvas rendering + pointer interaction for the graph.
 * Owns camera (pan/zoom), node dragging, hover/selection hit-testing.
 * Knows nothing about parsing; receives nodes/edges/metrics from main.js.
 */
import { computeLayout, nodeRadius } from "./layout.js";

export const LANGUAGE_COLORS = {
  JavaScript: "#f2c94c",
  TypeScript: "#4c8dff",
  "C#": "#b07fe8",
  Other: "#9aa4b2",
};

export class GraphRenderer {
  constructor(canvas, { onSelect } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onSelect = onSelect ?? (() => {});
    this.nodes = [];
    this.edges = [];
    this.metrics = new Map();
    this.inCycle = new Set();
    this.positions = new Map();
    this.camera = { x: 0, y: 0, scale: 1 };
    this.selectedId = null;
    this.hoverId = null;
    this.visibleIds = null; // null = all visible; Set = search/filter result
    this.drag = null;
    this.#bindPointer();
    this.resize();
  }

  setGraph(nodes, edges, metrics, inCycle) {
    this.nodes = nodes;
    this.edges = edges;
    this.metrics = metrics;
    this.inCycle = inCycle;
    this.relayout();
  }

  relayout() {
    const { width, height } = this.#viewSize();
    this.positions = computeLayout(this.nodes, this.edges, width, height);
    this.camera = { x: 0, y: 0, scale: 1 };
    this.draw();
  }

  setVisible(ids) {
    this.visibleIds = ids;
    this.draw();
  }

  select(id) {
    this.selectedId = id;
    this.draw();
  }

  zoomBy(factor) {
    this.camera.scale = Math.min(3, Math.max(0.25, this.camera.scale * factor));
    this.draw();
  }

  resetView() {
    this.camera = { x: 0, y: 0, scale: 1 };
    this.draw();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(300, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(300, Math.round(rect.height * dpr));
    this.dpr = dpr;
    this.draw();
  }

  #viewSize() {
    const rect = this.canvas.getBoundingClientRect();
    return { width: Math.max(300, rect.width), height: Math.max(300, rect.height) };
  }

  #toWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.camera.x) / this.camera.scale,
      y: (clientY - rect.top - this.camera.y) / this.camera.scale,
    };
  }

  #nodeAt(point) {
    // Topmost (last drawn) wins.
    for (let i = this.nodes.length - 1; i >= 0; i -= 1) {
      const node = this.nodes[i];
      const pos = this.positions.get(node.id);
      if (!pos) continue;
      if (Math.hypot(point.x - pos.x, point.y - pos.y) <= nodeRadius(node.codeLines) + 4) {
        return node;
      }
    }
    return null;
  }

  #bindPointer() {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture(event.pointerId);
      const point = this.#toWorld(event.clientX, event.clientY);
      const node = this.#nodeAt(point);
      this.drag = node
        ? { type: "node", id: node.id, dx: point.x - this.positions.get(node.id).x,
            dy: point.y - this.positions.get(node.id).y, moved: false }
        : { type: "pan", startX: event.clientX, startY: event.clientY,
            camX: this.camera.x, camY: this.camera.y, moved: false };
    });
    canvas.addEventListener("pointermove", (event) => {
      const point = this.#toWorld(event.clientX, event.clientY);
      if (!this.drag) {
        const hover = this.#nodeAt(point);
        const hoverId = hover?.id ?? null;
        if (hoverId !== this.hoverId) {
          this.hoverId = hoverId;
          canvas.style.cursor = hoverId ? "pointer" : "grab";
          this.draw();
        }
        return;
      }
      this.drag.moved = true;
      if (this.drag.type === "node") {
        this.positions.set(this.drag.id, { x: point.x - this.drag.dx, y: point.y - this.drag.dy });
      } else {
        this.camera.x = this.drag.camX + (event.clientX - this.drag.startX);
        this.camera.y = this.drag.camY + (event.clientY - this.drag.startY);
      }
      this.draw();
    });
    canvas.addEventListener("pointerup", (event) => {
      const wasClick = this.drag && !this.drag.moved;
      const point = this.#toWorld(event.clientX, event.clientY);
      this.drag = null;
      if (wasClick) {
        const node = this.#nodeAt(point);
        this.selectedId = node?.id ?? null;
        this.onSelect(this.selectedId);
        this.draw();
      }
    });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.1 : 0.9;
      const next = Math.min(3, Math.max(0.25, this.camera.scale * factor));
      const ratio = next / this.camera.scale;
      this.camera.x = mx - (mx - this.camera.x) * ratio;
      this.camera.y = my - (my - this.camera.y) * ratio;
      this.camera.scale = next;
      this.draw();
    }, { passive: false });
  }

  draw() {
    const { ctx } = this;
    if (!ctx) return;
    const { width, height } = this.#viewSize();
    ctx.setTransform(this.dpr ?? 1, 0, 0, this.dpr ?? 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(this.camera.x, this.camera.y);
    ctx.scale(this.camera.scale, this.camera.scale);

    const dimmed = (id) => this.visibleIds !== null && !this.visibleIds.has(id);
    const connected = new Set();
    if (this.selectedId) {
      connected.add(this.selectedId);
      for (const e of this.edges) {
        if (e.from === this.selectedId) connected.add(e.to);
        if (e.to === this.selectedId) connected.add(e.from);
      }
    }

    // Edges with arrowheads.
    for (const edge of this.edges) {
      const a = this.positions.get(edge.from);
      const b = this.positions.get(edge.to);
      if (!a || !b) continue;
      const inCycle = this.inCycle.has(edge.from) && this.inCycle.has(edge.to);
      const highlighted = this.selectedId && connected.has(edge.from) && connected.has(edge.to);
      ctx.globalAlpha = dimmed(edge.from) || dimmed(edge.to) ? 0.06
        : this.selectedId && !highlighted ? 0.15 : 0.75;
      ctx.strokeStyle = inCycle ? "#ff6b6b" : highlighted ? "#7dd3fc" : "#5b6b82";
      ctx.lineWidth = highlighted ? 2.2 : 1.3;
      if (edge.from === edge.to) {
        ctx.beginPath();
        ctx.arc(a.x, a.y - 26, 14, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const target = this.nodes.find((n) => n.id === edge.to);
      const trim = nodeRadius(target?.codeLines ?? 0) + 3;
      const ex = b.x - Math.cos(angle) * trim;
      const ey = b.y - Math.sin(angle) * trim;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - Math.cos(angle - 0.42) * 9, ey - Math.sin(angle - 0.42) * 9);
      ctx.lineTo(ex - Math.cos(angle + 0.42) * 9, ey - Math.sin(angle + 0.42) * 9);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
    }

    // Nodes.
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    for (const node of this.nodes) {
      const pos = this.positions.get(node.id);
      if (!pos) continue;
      const radius = nodeRadius(node.codeLines);
      const isSelected = node.id === this.selectedId;
      const isHover = node.id === this.hoverId;
      ctx.globalAlpha = dimmed(node.id) ? 0.18
        : this.selectedId && !connected.has(node.id) ? 0.45 : 1;

      if (this.inCycle.has(node.id)) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, radius + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#ff6b6b";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = LANGUAGE_COLORS[node.language] ?? LANGUAGE_COLORS.Other;
      ctx.fill();
      ctx.lineWidth = isSelected ? 3.5 : isHover ? 2.5 : 1.5;
      ctx.strokeStyle = isSelected ? "#ffffff" : "#0d1420";
      ctx.stroke();

      const score = this.metrics.get(node.id)?.hotspotScore;
      ctx.fillStyle = "#0d1420";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText(score === undefined ? "" : String(score), pos.x, pos.y + 4);

      ctx.fillStyle = "#e6edf7";
      ctx.font = "12px system-ui, sans-serif";
      ctx.fillText(node.name, pos.x, pos.y + radius + 16);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
