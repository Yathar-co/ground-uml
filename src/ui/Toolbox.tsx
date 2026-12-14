// Toolbox: the palette for the active diagram kind. Click a tool to arm it
// for one use; double-click to keep it armed (shown with a lock).

import { useState } from 'react';
import { DIAGRAM_TYPE_MAP, UTILITY_TOOLS, type ToolDef } from '../../shared/diagramTypes';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';

export const TOOL_DRAG_TYPE = 'application/x-grounduml-tool';

function ToolItem({ tool, compact }: { tool: ToolDef; compact: boolean }) {
  const active = useWorkspace((s) => s.activeTool === tool.id);
  const locked = useWorkspace((s) => s.activeTool === tool.id && s.toolLocked);
  const setTool = useWorkspace((s) => s.setTool);
  const hint = tool.kind === 'utility' ? (tool.id === 'select' ? ' (V)' : ' (H)') : tool.kind === 'node' ? ' — click the canvas or drag onto it; double-click to keep active' : ' — drag from one element to another; double-click to keep active';
  return (
    <button
      className={`tool${active ? ' active' : ''}`}
      title={`${tool.label}${hint}`}
      aria-pressed={active}
      aria-label={tool.label}
      onClick={() => setTool(tool.id, false)}
      onDoubleClick={() => setTool(tool.id, true)}
      draggable={tool.kind === 'node'}
      onDragStart={(e) => {
        // Shapes can be dragged straight onto the canvas.
        e.dataTransfer.setData(TOOL_DRAG_TYPE, tool.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
    >
      <Icon name={tool.icon} className={`tool-icon tool-${tool.kind}`} />
      {!compact && <span className="tool-label">{tool.label}</span>}
      {locked && !compact && <Icon name="lock" size={12} className="tool-lock" />}
    </button>
  );
}

export function Toolbox() {
  const diagramType = useWorkspace((s) => s.activeDiagramId);
  const type = useProject((s) => (diagramType ? s.doc?.elements[diagramType]?._type : undefined));
  const width = useWorkspace((s) => s.layout.toolboxWidth);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const compact = width < 110;
  const def = type ? DIAGRAM_TYPE_MAP[type] : undefined;

  if (!def) {
    return <div className="panel-empty">Open a diagram to see its tools.</div>;
  }

  return (
    <div className={`toolbox${compact ? ' compact' : ''}`}>
      <div className="tool-section">
        {UTILITY_TOOLS.map((t) => <ToolItem key={t.id} tool={t} compact={compact} />)}
      </div>
      {def.palette.map((section) => {
        const isCollapsed = collapsed.has(section.title);
        return (
          <div className="tool-section" key={section.title}>
            {!compact && (
              <button
                className="tool-section-title"
                aria-expanded={!isCollapsed}
                onClick={() =>
                  setCollapsed((prev) => {
                    const next = new Set(prev);
                    if (next.has(section.title)) next.delete(section.title);
                    else next.add(section.title);
                    return next;
                  })
                }
              >
                <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={12} />
                {section.title}
              </button>
            )}
            {!isCollapsed && section.tools.map((t) => <ToolItem key={section.title + t.id} tool={t} compact={compact} />)}
          </div>
        );
      })}
    </div>
  );
}

/** Title shown in the toolbox panel header (the active diagram kind). */
export function useToolboxTitle(): string {
  const id = useWorkspace((s) => s.activeDiagramId);
  const type = useProject((s) => (id ? s.doc?.elements[id]?._type : undefined));
  return type ? DIAGRAM_TYPE_MAP[type]?.label.replace(' Diagram', '') ?? 'Toolbox' : 'Toolbox';
}
