// Modal dialogs: confirmation, About and the keyboard shortcut reference.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { COMMANDS } from '../../shared/commands';
import { buildMenuTemplate, type MenuNode } from '../../shared/menu';
import type { AppInfo } from '../../shared/ipc';
import { formatAccelerator, PLAIN_SHORTCUTS } from '../app/keymap';
import { getAppInfo, menuPlatform } from '../shell/bridge';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';

function Modal({ title, children, footer, onClose, width = 420 }: { title: string; children: ReactNode; footer: ReactNode; onClose: () => void; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    // Focus the marked control, or the dialog itself when none is marked.
    const target = (el?.querySelector('[data-autofocus]') as HTMLElement | null) ?? el;
    target?.focus();
    return () => prev?.focus?.();
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className="modal"
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
          // Keep Tab focus inside the dialog.
          if (e.key === 'Tab') {
            const focusables = Array.from(ref.current!.querySelectorAll<HTMLElement>('button, [href], input, textarea, select, [tabindex="0"]'));
            if (!focusables.length) return;
            const first = focusables[0], last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }}
      >
        <div className="modal-title">{title}</div>
        <div className="modal-body">{children}</div>
        <div className="modal-footer">{footer}</div>
      </div>
    </div>
  );
}

function AboutDialog({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    getAppInfo().then(setInfo, () => setInfo(null));
  }, []);
  return (
    <Modal title="About GroundUML" onClose={onClose} footer={<button className="btn primary" data-autofocus onClick={onClose}>OK</button>}>
      <div className="about">
        <div className="about-logo"><Icon name="logo" size={44} /></div>
        <div>
          <div className="about-name">GroundUML</div>
          <div className="about-version">Version {info?.version ?? '…'}</div>
          <p className="about-text">A desktop UML modelling application for structural and behavioural diagrams, with .mdj project files.</p>
          {info && (
            <dl className="about-meta">
              <dt>Electron</dt><dd>{info.versions.electron}</dd>
              <dt>Chromium</dt><dd>{info.versions.chrome}</dd>
              <dt>Node.js</dt><dd>{info.versions.node}</dd>
              <dt>Platform</dt><dd>{info.platform}{info.arch ? ` (${info.arch})` : ''}</dd>
            </dl>
          )}
        </div>
      </div>
    </Modal>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const groups: { title: string; rows: { keys: string; label: string }[] }[] = [];
  const collect = (nodes: MenuNode[], title: string) => {
    const rows: { keys: string; label: string }[] = [];
    const walk = (list: MenuNode[]) => {
      for (const n of list) {
        if (n.kind === 'command') {
          const def = COMMANDS[n.command];
          if (rows.some((r) => r.label === def?.label)) continue;
          if (def?.accelerator && !def.pending) rows.push({ keys: formatAccelerator(def.accelerator), label: def.label });
        } else if (n.kind === 'role' && n.accelerator) rows.push({ keys: formatAccelerator(n.accelerator), label: n.label });
        else if (n.kind === 'submenu') walk(n.items);
      }
    };
    walk(nodes);
    if (rows.length) groups.push({ title, rows });
  };
  for (const menu of buildMenuTemplate(menuPlatform)) if (menu.kind === 'submenu') collect(menu.items, menu.label);
  groups.push({ title: 'Canvas & Tools', rows: PLAIN_SHORTCUTS });

  return (
    <Modal title="Keyboard Shortcuts" onClose={onClose} width={640} footer={<button className="btn primary" data-autofocus onClick={onClose}>Close</button>}>
      <div className="shortcuts">
        {groups.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            {g.rows.map((r) => (
              <div className="shortcut-row" key={g.title + r.label + r.keys}>
                <span>{r.label}</span>
                <kbd>{r.keys}</kbd>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}

export function Dialogs() {
  const dialog = useWorkspace((s) => s.dialog);
  const openDialog = useWorkspace((s) => s.openDialog);
  const close = () => openDialog(null);
  if (!dialog) return null;

  switch (dialog.kind) {
    case 'about':
      return <AboutDialog onClose={close} />;
    case 'shortcuts':
      return <ShortcutsDialog onClose={close} />;
    case 'confirm':
      return (
        <Modal
          title={dialog.title}
          onClose={() => { close(); dialog.onCancel?.(); }}
          footer={
            <>
              {dialog.secondaryLabel && (
                <button
                  className="btn footer-left"
                  onClick={() => {
                    close();
                    dialog.onSecondary?.();
                  }}
                >
                  {dialog.secondaryLabel}
                </button>
              )}
              {/* Destructive actions default to Cancel so Enter never destroys data. */}
              <button className="btn" data-autofocus={dialog.destructive || undefined} onClick={() => { close(); dialog.onCancel?.(); }}>Cancel</button>
              <button
                className={`btn ${dialog.destructive ? 'danger' : 'primary'}`}
                data-autofocus={!dialog.destructive || undefined}
                onClick={() => {
                  close();
                  dialog.onConfirm();
                }}
              >
                {dialog.confirmLabel}
              </button>
            </>
          }
        >
          <div className="confirm">
            <Icon name="warning" size={28} className="confirm-icon" />
            <p>{dialog.message}</p>
          </div>
        </Modal>
      );
  }
}
