// Main toolbar. On macOS it doubles as the window title bar (unified style),
// leaving room for the traffic-light buttons and acting as a drag region.

import { useState } from 'react';
import { COMMANDS, EXPORT_FORMATS, EXPORT_PREFIX } from '../../shared/commands';
import { isChecked, isEnabled, runCommand } from '../app/commands';
import { formatAccelerator } from '../app/keymap';
import { DEFAULT_VIEWPORT, formatZoom } from '../diagram/viewport';
import { isDesktop, isMacLike } from '../shell/bridge';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';
import { MenuList } from './MenuList';
import { addDiagramEntries } from './menuEntries';

/** Enabled/checked state of a command, kept current as either store changes. */
export function useCommandState(command: string) {
  // Re-render when the project document changes or when the workspace-derived
  // state of this command changes; the values themselves are read fresh.
  useProject((s) => s.doc);
  useWorkspace(() => `${isEnabled(command)}|${isChecked(command)}`);
  return {
    enabled: isEnabled(command),
    pressed: COMMANDS[command]?.checkbox ? isChecked(command) : undefined,
  };
}

function ToolButton({ command, icon, label }: { command: string; icon: string; label?: string }) {
  const def = COMMANDS[command];
  const { enabled, pressed } = useCommandState(command);
  const accel = formatAccelerator(def.accelerator);
  const tip = def.pending ? `${def.label} — ${def.pending}` : `${def.label}${accel ? ` (${accel})` : ''}`;
  return (
    <button
      className={`tb-btn${pressed ? ' pressed' : ''}`}
      disabled={!enabled}
      aria-pressed={pressed}
      aria-label={def.label}
      title={tip}
      onClick={() => runCommand(command)}
    >
      <Icon name={icon} />
      {label && <span className="tb-label">{label}</span>}
    </button>
  );
}

function AddDiagramButton() {
  const hasProject = useProject((s) => !!s.doc);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        className={`tb-btn tb-dropdown${menu ? ' pressed' : ''}`}
        disabled={!hasProject}
        title="Add a diagram to the selected model or package"
        aria-haspopup="menu"
        aria-expanded={!!menu}
        onMouseDown={(e) => {
          if (menu) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: r.left, y: r.bottom + 2 });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: r.left, y: r.bottom + 2 });
          }
        }}
      >
        <Icon name="addDiagram" />
        <span className="tb-label">Add Diagram</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {menu && <MenuList items={addDiagramEntries(hasProject)} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </>
  );
}

function ExportButton() {
  const hasProject = useProject((s) => !!s.doc);
  useWorkspace((s) => s.activeDiagramId);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const open = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setMenu({ x: r.left, y: r.bottom + 2 });
  };
  return (
    <>
      <button
        className={`tb-btn tb-dropdown${menu ? ' pressed' : ''}`}
        disabled={!hasProject}
        title="Export the diagram as an image or PDF, or the model as JSON/MDJ"
        aria-haspopup="menu"
        aria-expanded={!!menu}
        aria-label="Export"
        onMouseDown={(e) => {
          if (menu) return;
          e.preventDefault();
          open(e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            open(e.currentTarget);
          }
        }}
      >
        <Icon name="export" />
        <Icon name="chevronDown" size={12} />
      </button>
      {menu && (
        <MenuList
          items={EXPORT_FORMATS.map(([k, label]) => ({ kind: 'item' as const, label, disabled: !isEnabled(EXPORT_PREFIX + k), onSelect: () => runCommand(EXPORT_PREFIX + k) }))}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}

function ZoomControl() {
  const zoom = useWorkspace((s) => (s.activeDiagramId ? (s.viewports[s.activeDiagramId] ?? DEFAULT_VIEWPORT).zoom : null));
  return (
    <div className="tb-group">
      <ToolButton command="diagram.zoomOut" icon="zoomOut" />
      <button
        className="tb-btn tb-zoom"
        disabled={zoom === null}
        title={`Actual size (${formatAccelerator(COMMANDS['diagram.zoomReset'].accelerator)})`}
        onClick={() => runCommand('diagram.zoomReset')}
      >
        {zoom === null ? '—' : formatZoom(zoom)}
      </button>
      <ToolButton command="diagram.zoomIn" icon="zoomIn" />
    </div>
  );
}

export function Toolbar() {
  const name = useProject((s) => s.doc?.elements[s.doc.rootId]?.name ?? null);
  const dirty = useProject((s) => s.dirty);
  const unified = isDesktop && isMacLike;
  return (
    // On macOS the toolbar is the title bar: its empty areas move the window.
    <div className={`toolbar${unified ? ' unified' : ''}`} data-tauri-drag-region={unified || undefined}>
      <div className="tb-group">
        <ToolButton command="file.newProject" icon="newFile" />
        <ToolButton command="file.openProject" icon="open" />
        <ToolButton command="file.save" icon="save" />
      </div>
      <div className="tb-sep" />
      <div className="tb-group">
        <ToolButton command="edit.undo" icon="undo" />
        <ToolButton command="edit.redo" icon="redo" />
      </div>
      <div className="tb-sep" />
      <AddDiagramButton />
      <div className="tb-sep" />
      <ZoomControl />
      <ToolButton command="diagram.zoomFit" icon="fit" />
      <div className="tb-sep" />
      <div className="tb-group">
        <ToolButton command="format.showGrid" icon="grid" />
        <ToolButton command="format.snapToGrid" icon="snap" />
        <ToolButton command="tools.validate" icon="validate" />
      </div>
      <div className="tb-sep" />
      <ExportButton />

      <div className="tb-title" data-tauri-drag-region={unified || undefined} title={name ?? undefined}>
        {name ? (
          <>
            <span className="tb-title-name">{name}</span>
            {dirty && <span className="tb-title-edited"> — Edited</span>}
          </>
        ) : (
          'GroundUML'
        )}
      </div>

      <div className="tb-group tb-right">
        <ToolButton command="window.toggleExplorer" icon="panelLeft" />
        <ToolButton command="window.toggleToolbox" icon="toolbox" />
        <ToolButton command="window.toggleBottomPanel" icon="panelBottom" />
        <ToolButton command="window.toggleInspector" icon="panelRight" />
      </div>
    </div>
  );
}
