// Central workspace: diagram tabs above the active diagram's canvas.

import { DIAGRAM_TYPE_MAP } from '../../shared/diagramTypes';
import { newProject } from '../app/commands';
import { openProject, openRecent } from '../app/files';
import { formatAccelerator } from '../app/keymap';
import { COMMANDS } from '../../shared/commands';
import { DiagramCanvas } from '../diagram/DiagramCanvas';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';

function DiagramTabs() {
  const tabs = useWorkspace((s) => s.openTabs);
  const active = useWorkspace((s) => s.activeDiagramId);
  const elements = useProject((s) => s.doc?.elements);
  const { openDiagram, closeDiagram, select } = useWorkspace.getState();
  if (!tabs.length || !elements) return null;
  return (
    <div className="tabs" role="tablist" aria-label="Open diagrams">
      {tabs.map((id) => {
        const el = elements[id];
        if (!el) return null;
        const def = DIAGRAM_TYPE_MAP[el._type];
        return (
          <div
            key={id}
            role="tab"
            aria-selected={id === active}
            tabIndex={id === active ? 0 : -1}
            className={`tab${id === active ? ' active' : ''}`}
            title={`${el.name} — ${def?.label ?? el._type}`}
            onMouseDown={(e) => {
              if (e.button === 0) {
                openDiagram(id);
                select([id]);
              }
            }}
            onAuxClick={(e) => {
              if (e.button === 1) closeDiagram(id);
            }}
          >
            <Icon name={def?.icon ?? 'classDiagram'} size={14} />
            <span className="tab-label">{el.name || '(unnamed)'}</span>
            <button
              className="tab-close"
              aria-label={`Close ${el.name}`}
              title="Close diagram"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => closeDiagram(id)}
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function StartPage() {
  const recent = useWorkspace((s) => s.recent);
  return (
    <div className="start-page">
      <div className="start-card">
        <div className="start-brand">
          <Icon name="logo" size={40} />
          <div>
            <div className="start-title">GroundUML</div>
            <div className="start-sub">UML modelling for structural and behavioural design</div>
          </div>
        </div>
        <div className="start-actions">
          <button className="start-action" onClick={newProject}>
            <Icon name="newFile" size={20} />
            <span>
              <strong>New Project</strong>
              <small>Start with an empty model and a class diagram</small>
            </span>
            <kbd>{formatAccelerator(COMMANDS['file.newProject'].accelerator)}</kbd>
          </button>
          <button className="start-action" onClick={openProject}>
            <Icon name="open" size={20} />
            <span>
              <strong>Open Project…</strong>
              <small>Open a GroundUML or StarUML .mdj model</small>
            </span>
            <kbd>{formatAccelerator(COMMANDS['file.openProject'].accelerator)}</kbd>
          </button>
        </div>
        {recent.length > 0 && (
          <div className="start-recent">
            <h3>Recent</h3>
            {recent.map((p, i) => (
              <button key={p} className="start-recent-row" title={p} onClick={() => openRecent(i)}>
                <Icon name="model" size={14} />
                <span className="start-recent-name">{p.split(/[\\/]/).pop()}</span>
                <span className="start-recent-path">{p}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Workspace() {
  const hasProject = useProject((s) => !!s.doc);
  const active = useWorkspace((s) => s.activeDiagramId);
  if (!hasProject) return <StartPage />;
  return (
    <div className="workspace">
      <DiagramTabs />
      {active ? (
        <DiagramCanvas key={active} diagramId={active} />
      ) : (
        <div className="workspace-empty">
          <Icon name="classDiagram" size={32} />
          <p>No diagram is open.</p>
          <p className="muted">Double-click a diagram in the Model Explorer, or use Model ▸ Add Diagram.</p>
        </div>
      )}
    </div>
  );
}
