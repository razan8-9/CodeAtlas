/**
 * layout.js — deterministic force-directed layout.
 * Shared by the canvas renderer and the preview generator so the preview
 * shows the same graph the app computes. Seeded by node order: no
 * Math.random(), so results are reproducible in tests and previews.
 */
export function computeLayout(nodes, edges, width = 900, height = 620, iterations = 260) {
  const positions = new Map();
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.36;

  nodes.forEach((node, i) => {
    const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
    positions.set(node.id, {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    });
  });

  const ids = nodes.map((n) => n.id);
  for (let step = 0; step < iterations; step += 1) {
    const cooling = 1 - step / iterations;
    // Repulsion between every pair.
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = positions.get(ids[i]);
        const b = positions.get(ids[j]);
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) { dx = (i - j) || 1; dy = 1; distSq = dx * dx + dy * dy; }
        const force = (9000 * cooling) / distSq;
        const dist = Math.sqrt(distSq);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx += fx; a.vy += fy;
        b.vx -= fx; b.vy -= fy;
      }
    }
    // Springs along dependency edges.
    for (const edge of edges) {
      const a = positions.get(edge.from);
      const b = positions.get(edge.to);
      if (!a || !b || edge.from === edge.to) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const force = (dist - 170) * 0.012 * cooling;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx; a.vy += fy;
      b.vx -= fx; b.vy -= fy;
    }
    // Gentle pull to centre + integrate with damping.
    for (const pos of positions.values()) {
      pos.vx += (cx - pos.x) * 0.004 * cooling;
      pos.vy += (cy - pos.y) * 0.004 * cooling;
      pos.x += pos.vx;
      pos.y += pos.vy;
      pos.vx *= 0.82;
      pos.vy *= 0.82;
      pos.x = Math.min(width - 40, Math.max(40, pos.x));
      pos.y = Math.min(height - 40, Math.max(40, pos.y));
    }
  }

  return new Map([...positions].map(([id, p]) => [id, { x: p.x, y: p.y }]));
}

export function nodeRadius(codeLines) {
  return Math.min(30, 13 + Math.sqrt(Math.max(0, codeLines)) * 1.35);
}
