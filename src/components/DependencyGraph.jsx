import { useEffect, useMemo } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

function buildFlowData(anatomy) {
  const tables = anatomy?.tables || [];
  const ctes = anatomy?.ctes || [];
  const joins = anatomy?.joins || [];
  const verb = anatomy?.statementTypes?.[0] || 'QUERY';

  const physicalTables = tables.filter((t) => !t.isCte).slice(0, 7);
  const cteNodes = ctes.slice(0, 6);
  const hasCtes = cteNodes.length > 0;

  const nodes = [];
  const edges = [];

  const colSourceX = 16;
  const colCteX = 210;
  const colOutX = hasCtes ? 405 : 250;

  physicalTables.forEach((t, idx) => {
    const id = `tbl:${t.name.toLowerCase()}`;
    nodes.push({
      id,
      position: { x: colSourceX, y: 18 + idx * 66 },
      data: {
        label: `${t.name}${t.alias ? ` (${t.alias})` : ''}`,
      },
      style: {
        background: 'var(--bg-panel)',
        color: 'var(--text-primary)',
        border: '1px solid var(--accent)',
        borderRadius: '8px',
        fontSize: '11px',
        fontFamily: 'var(--font-mono)',
        fontWeight: 600,
        padding: '7px 11px',
        width: 148,
      },
    });
  });

  if (hasCtes) {
    cteNodes.forEach((c, idx) => {
      const id = `cte:${c.name.toLowerCase()}`;
      nodes.push({
        id,
        position: { x: colCteX, y: 24 + idx * 72 },
        data: { label: `CTE: ${c.name}` },
        style: {
          background: 'var(--bg-panel)',
          color: 'var(--text-primary)',
          border: '1px solid var(--tok-keyword)',
          borderRadius: '8px',
          fontSize: '11px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600,
          padding: '7px 11px',
          width: 148,
        },
      });

      (c.dependsOn || []).forEach((depName) => {
        const depLower = depName.toLowerCase();
        const sourceId = physicalTables.some((t) => t.name.toLowerCase() === depLower)
          ? `tbl:${depLower}`
          : cteNodes.some((x) => x.name.toLowerCase() === depLower)
            ? `cte:${depLower}`
            : null;
        if (sourceId && sourceId !== id) {
          edges.push({
            id: `e-${sourceId}-${id}`,
            source: sourceId,
            target: id,
            animated: true,
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { stroke: 'var(--accent)', strokeWidth: 1.5 },
          });
        }
      });
    });
  }

  const maxRows = Math.max(physicalTables.length, cteNodes.length, 1);
  const outId = 'out:result';
  nodes.push({
    id: outId,
    position: { x: colOutX, y: Math.max(24, Math.round((maxRows * 66) / 2 - 20)) },
    data: {
      label: `${verb} (${joins.length} join${joins.length === 1 ? '' : 's'})`,
    },
    style: {
      background: 'var(--bg-surface)',
      color: 'var(--text-primary)',
      border: '1.5px solid var(--ok)',
      borderRadius: '8px',
      fontSize: '11px',
      fontFamily: 'var(--font-mono)',
      fontWeight: 700,
      padding: '8px 12px',
      width: 132,
    },
  });

  if (hasCtes) {
    cteNodes.forEach((c) => {
      edges.push({
        id: `e-cte-${c.name.toLowerCase()}-out`,
        source: `cte:${c.name.toLowerCase()}`,
        target: outId,
        animated: true,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { stroke: 'var(--tok-keyword)', strokeWidth: 1.5 },
      });
    });
  }

  physicalTables.forEach((t) => {
    const tid = `tbl:${t.name.toLowerCase()}`;
    const alreadyConnected = edges.some((e) => e.source === tid);
    const joinMeta = joins.find((j) => j.table.toLowerCase() === t.name.toLowerCase());
    if (!alreadyConnected || joinMeta) {
      edges.push({
        id: `e-${tid}-out`,
        source: tid,
        target: outId,
        animated: true,
        label: joinMeta ? joinMeta.joinType.replace(' JOIN', '') : '',
        labelStyle: { fill: 'var(--text-secondary)', fontSize: 10, fontFamily: 'var(--font-mono)' },
        labelBgStyle: { fill: 'var(--bg-elevated)' },
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { stroke: 'var(--accent)', strokeWidth: 1.5 },
      });
    }
  });

  return { nodes, edges };
}

/**
 * Interactive Visual Query Map powered by @xyflow/react (React Flow).
 */
export function DependencyGraph({ anatomy }) {
  const initialData = useMemo(() => buildFlowData(anatomy), [anatomy]);
  const [nodes, setNodes, onNodesChange] = useNodesState(initialData.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialData.edges);

  useEffect(() => {
    setNodes(initialData.nodes);
    setEdges(initialData.edges);
  }, [initialData, setNodes, setEdges]);

  if ((anatomy?.tables?.length || 0) === 0 && (anatomy?.ctes?.length || 0) === 0) {
    return (
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', padding: '8px 0' }}>
        No tables or CTEs detected yet. Add a FROM, JOIN, or WITH clause to map query relationships.
      </div>
    );
  }

  return (
    <div
      style={{
        height: 260,
        width: '100%',
        borderRadius: 8,
        overflow: 'hidden',
        border: '1px solid var(--border-subtle)',
        background: 'var(--bg-elevated)',
      }}
      aria-label="Interactive React Flow Query Map"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={16} size={1} color="var(--border-subtle)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
