// Status bar: document status, selection, active tool, pointer coordinates,
// grid/snap toggles and zoom.

import { DIAGRAM_TYPE_MAP, UTILITY_TOOLS } from '../../shared/diagramTypes';
import { runCommand } from '../app/commands';
import { DEFAULT_VIEWPORT, formatZoom, snap, ZOOM_STEPS, zoomAt } from '../diagram/viewport';
import { typeLabel } from '../model/project';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';

export function StatusBar() {
  const doc = useProject((s) => s.doc);
  const dirty = useProject((s) => s.dirty);
  const selection = useWorkspace((s) => s.selection);
  const activeTool = useWorkspace((s) => s.activeTool);
  const toolLocked = useWorkspace((s) => s.toolLocked);
  const cursor = useWorkspace((s) => s.cursor);
  const grid = useWorkspace((s) => s.grid);
  const activeId = useWorkspace((s) => s.activeDiagramId);
  const vp = useWorkspace((s) => (s.activeDiagramId ? s.viewports[s.activeDiagramId] ?? DEFAULT_VIEWPORT : null));
  const { setGrid } = useWorkspace.getState();

  const selected = doc && selection[0] ? doc.elements[selection[0]] : undefined;
  const diagramType = activeId && doc ? doc.elements[activeId]?._type : undefined;
  const tool =
    UTILITY_TOOLS.find((t) => t.id === activeTool) ??
    DIAGRAM_TYPE_MAP[diagramType ?? '']?.palette.flatMap((s) => s.tools).find((t) => t.id === activeTool);

  const setZoom = (z: number) => {
    const s = useWorkspace.getState();
    if (!s.activeDiagramId || !vp) return;
    s.setViewport(s.activeDiagramId, zoomAt(vp, z, { x: s.canvasSize.width / 2, y: s.canvasSize.height / 2 }));
  };

  const coords = cursor ? (grid.snap ? { x: snap(cursor.x, grid.size), y: snap(cursor.y, grid.size) } : { x: Math.round(cursor.x), y: Math.round(cursor.y) }) : null;

  return (
    <div className="statusbar">
      <span className={`sb-item sb-doc${dirty ? ' dirty' : ''}${doc ? '' : ' none'}`} title={dirty ? 'The project has unsaved changes' : undefined}>
        <span className="sb-dot" />
        {doc ? (dirty ? 'Modified' : 'No changes') : 'No project'}
      </span>
      {selected && (
        <span className="sb-item sb-selection" title="Selection">
          {typeLabel(selected._type)}: <strong>{selected.name || '(unnamed)'}</strong>
        </span>
      )}
      {activeId && tool && (
        <span className="sb-item" title="Active tool">
          <Icon name={tool.icon} size={13} /> {tool.label}{toolLocked ? ' (locked)' : ''}
        </span>
      )}
      <span className="sb-spacer" />
      {activeId && (
        <>
          <span className="sb-item sb-coords mono" title={grid.snap ? 'Pointer position, snapped to grid' : 'Pointer position'}>
            {coords ? `X ${coords.x}  Y ${coords.y}` : 'X —  Y —'}
          </span>
          <button className={`sb-btn${grid.visible ? ' on' : ''}`} title="Show grid" aria-pressed={grid.visible} onClick={() => runCommand('format.showGrid')}>
            <Icon name="grid" size={13} /> {grid.size}px
          </button>
          <button className={`sb-btn${grid.snap ? ' on' : ''}`} title="Snap to grid" aria-pressed={grid.snap} onClick={() => setGrid({ snap: !grid.snap })}>
            <Icon name="snap" size={13} /> Snap
          </button>
          <span className="sb-zoom">
            <button className="sb-btn" title="Zoom out" aria-label="Zoom out" onClick={() => runCommand('diagram.zoomOut')}>
              <Icon name="zoomOut" size={13} />
            </button>
            <select
              className="sb-select"
              aria-label="Zoom level"
              value={vp ? String(vp.zoom) : ''}
              onChange={(e) => setZoom(Number(e.target.value))}
            >
              {vp && !ZOOM_STEPS.some((z) => Math.abs(z - vp.zoom) < 1e-6) && <option value={String(vp.zoom)}>{formatZoom(vp.zoom)}</option>}
              {ZOOM_STEPS.map((z) => <option key={z} value={String(z)}>{formatZoom(z)}</option>)}
            </select>
            <button className="sb-btn" title="Zoom in" aria-label="Zoom in" onClick={() => runCommand('diagram.zoomIn')}>
              <Icon name="zoomIn" size={13} />
            </button>
          </span>
        </>
      )}
    </div>
  );
}
