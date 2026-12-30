import type { RunMapNode } from '@shared/combat';
import { NODE_KIND_ICONS, NODE_KIND_LABELS } from '@shared/dungeons';

interface RunMapProps {
  map: readonly RunMapNode[];
  pathNodeIds: readonly string[];
  nodeId: string;
  expanded: boolean;
  /** Deepways floor map (#390): row/col are grid cells; unvisited rooms show no icon */
  grid?: boolean;
}

/**
 * Route map (#166). Collapsed: a 160x60 dot strip (current, visited, reachable). Expanded: node icons.
 * One column per map row, left to right; a row's nodes stack top to bottom by column.
 * Grid mode: one cell per room at (row, col).
 */
export function RunMap({ map, pathNodeIds, nodeId, expanded, grid = false }: RunMapProps) {
  const rows = map.reduce((n, node) => Math.max(n, node.row + 1), 0);
  if (map.length === 0) return null;
  const minRow = Math.min(...map.map((n) => n.row));
  const minCol = Math.min(...map.map((n) => n.col));
  const cell = expanded ? 40 : 14;
  const pad = expanded ? 26 : 9;
  const w = grid ? pad * 2 + (rows - 1 - minRow) * cell : expanded ? 520 : 160;
  const h = grid ? pad * 2 + (Math.max(...map.map((n) => n.col)) - minCol) * cell : expanded ? 150 : 60;
  const perRow = new Map<number, number>();
  for (const node of map) perRow.set(node.row, (perRow.get(node.row) ?? 0) + 1);
  const pos = (node: RunMapNode) => {
    if (grid) return { x: pad + (node.row - minRow) * cell, y: pad + (node.col - minCol) * cell };
    const n = perRow.get(node.row) ?? 1;
    const x = pad + (node.row * (w - pad * 2)) / Math.max(1, rows - 1);
    const y = n === 1 ? h / 2 : pad + (node.col * (h - pad * 2)) / (n - 1);
    return { x, y };
  };
  const byId = new Map(map.map((node) => [node.id, node]));
  const visited = new Set(pathNodeIds);
  const reachable = new Set(byId.get(nodeId)?.next ?? []);
  const walked = new Set(pathNodeIds.slice(1).map((id, i) => `${pathNodeIds[i]}>${id}`));
  const r = expanded ? 15 : 3.5;

  return (
    <svg
      role="img"
      aria-label={grid ? 'Floor map' : 'Route map'}
      width={w}
      height={h}
      className="rounded-2xl border border-white/10 bg-slate-900/85 shadow-xl shadow-black/40 backdrop-blur-md"
    >
      {map.flatMap((node) =>
        node.next.map((nextId) => {
          const to = byId.get(nextId);
          if (!to) return null;
          const a = pos(node);
          const b = pos(to);
          // Grid doors are two-way: a walk either way lights the edge
          const on = walked.has(`${node.id}>${nextId}`) || walked.has(`${nextId}>${node.id}`);
          return (
            <line
              key={`${node.id}>${nextId}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={on ? '#fcd34d' : '#475569'}
              strokeOpacity={on ? 0.9 : 0.45}
              strokeWidth={on ? (expanded ? 2.5 : 1.6) : 1}
            />
          );
        })
      )}
      {map.map((node) => {
        const { x, y } = pos(node);
        const current = node.id === nodeId;
        const fill = current ? '#ffffff' : visited.has(node.id) ? '#fcd34d' : reachable.has(node.id) ? '#0f172a' : '#334155';
        const stroke = current ? '#f59e0b' : reachable.has(node.id) ? '#34d399' : 'none';
        const known = !grid || current || visited.has(node.id);
        return (
          <g key={node.id}>
            {known && <title>{NODE_KIND_LABELS[node.kind]}</title>}
            <circle
              cx={x}
              cy={y}
              r={current && !expanded ? r + 1.5 : r}
              fill={expanded ? (current ? '#1e293b' : visited.has(node.id) ? '#422006' : '#0f172a') : fill}
              stroke={expanded ? (current ? '#f59e0b' : reachable.has(node.id) ? '#34d399' : visited.has(node.id) ? '#fcd34d' : '#334155') : stroke}
              strokeWidth={expanded ? 2 : 1.4}
            />
            {expanded && known && (
              <text x={x} y={y + 5} textAnchor="middle" fontSize={14} opacity={visited.has(node.id) || reachable.has(node.id) || current ? 1 : 0.55}>
                {NODE_KIND_ICONS[node.kind]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
