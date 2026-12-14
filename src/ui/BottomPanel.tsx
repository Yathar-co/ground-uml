// Bottom panel: Output log and Validation results.

import { useEffect, useRef } from 'react';
import { isDiagramType } from '../../shared/diagramTypes';
import { runCommand } from '../app/commands';
import { ancestors } from '../model/project';
import { useProject } from '../store/projectStore';
import { useWorkspace, type BottomTab } from '../store/workspaceStore';
import { Icon } from './icons';

const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour12: false });
const LEVEL_ICON = { info: 'info', warn: 'warning', error: 'error' } as const;

function OutputView() {
  const output = useWorkspace((s) => s.output);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [output.length]);
  if (!output.length) return <div className="panel-empty left">No output yet.</div>;
  return (
    <div className="log" ref={ref} role="log" aria-live="polite">
      {output.map((e) => (
        <div key={e.id} className={`log-row ${e.level}`}>
          <span className="log-time">{fmtTime(e.time)}</span>
          <Icon name={LEVEL_ICON[e.level]} size={13} className="log-icon" />
          <span className="log-text">{e.text}</span>
        </div>
      ))}
    </div>
  );
}

function ValidationView() {
  const { issues, ranAt } = useWorkspace((s) => s.validation);
  const doc = useProject((s) => s.doc);
  const { select, openDiagram } = useWorkspace.getState();
  if (!ranAt) {
    return (
      <div className="panel-empty left">
        The model has not been validated yet.{' '}
        <button className="link-btn" disabled={!doc} onClick={() => runCommand('tools.validate')}>Validate now (F9)</button>
      </div>
    );
  }
  if (!issues.length) {
    return (
      <div className="panel-empty left ok">
        <Icon name="check" size={14} /> No problems found · checked at {fmtTime(ranAt)}
      </div>
    );
  }
  return (
    <table className="issues">
      <thead>
        <tr><th style={{ width: 90 }}>Severity</th><th>Message</th><th style={{ width: '32%' }}>Element</th></tr>
      </thead>
      <tbody>
        {issues.map((i, n) => {
          const el = doc?.elements[i.elementId];
          const path = el && doc ? [...ancestors(doc, el._id).reverse().map((a) => a.name), el.name].join(' ▸ ') : '(deleted)';
          return (
            <tr
              key={n}
              className={el ? 'clickable' : ''}
              onClick={() => {
                if (!el) return;
                select([el._id]);
                if (isDiagramType(el._type)) openDiagram(el._id);
              }}
            >
              <td><span className={`sev ${i.severity}`}><Icon name={i.severity === 'warning' ? 'warning' : i.severity} size={13} />{i.severity}</span></td>
              <td>{i.message}</td>
              <td className="muted">{path}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function BottomPanel() {
  const tab = useWorkspace((s) => s.layout.bottomTab);
  const outputCount = useWorkspace((s) => s.output.length);
  const issueCount = useWorkspace((s) => s.validation.issues.length);
  const { setBottomTab, togglePanel } = useWorkspace.getState();
  const hasProject = useProject((s) => !!s.doc);

  const tabs: { id: BottomTab; label: string; count: number }[] = [
    { id: 'output', label: 'Output', count: outputCount },
    { id: 'validation', label: 'Validation', count: issueCount },
  ];

  return (
    <div className="bottom-panel">
      <div className="panel-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`panel-tab${tab === t.id ? ' active' : ''}`} onClick={() => setBottomTab(t.id)}>
            {t.label}
            {t.count > 0 && <span className="count">{t.count}</span>}
          </button>
        ))}
        <div className="panel-tabs-spacer" />
        {tab === 'output' ? (
          <button className="icon-btn" title="Clear output" aria-label="Clear output" disabled={!outputCount} onClick={() => runCommand('tools.clearOutput')}>
            <Icon name="trash" size={14} />
          </button>
        ) : (
          <button className="icon-btn" title="Validate model (F9)" aria-label="Validate model" disabled={!hasProject} onClick={() => runCommand('tools.validate')}>
            <Icon name="validate" size={14} />
          </button>
        )}
        <button className="icon-btn" title="Hide panel" aria-label="Hide panel" onClick={() => togglePanel('bottom')}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="panel-body">{tab === 'output' ? <OutputView /> : <ValidationView />}</div>
    </div>
  );
}
