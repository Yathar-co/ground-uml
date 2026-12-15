// Application shell: wires the stores to the desktop bridge (native menu,
// title, document-edited state) and lays out the panels.

import { useEffect } from 'react';
import { DIAGRAM_TYPE_MAP, UTILITY_TOOLS } from '../../shared/diagramTypes';
import { desktop, isDesktop, isMacLike } from '../shell/bridge';
import { useProject } from '../store/projectStore';
import { DEFAULT_LAYOUT, useWorkspace } from '../store/workspaceStore';
import { BottomPanel } from '../ui/BottomPanel';
import { Dialogs } from '../ui/Dialogs';
import { Inspector } from '../ui/Inspector';
import { MenuBar } from '../ui/MenuBar';
import { ModelExplorer } from '../ui/ModelExplorer';
import { Splitter } from '../ui/Splitter';
import { StatusBar } from '../ui/StatusBar';
import { Toolbar } from '../ui/Toolbar';
import { Toolbox, useToolboxTitle } from '../ui/Toolbox';
import { Workspace } from '../ui/Workspace';
import { Icon } from '../ui/icons';
import { computeMenuState, newProject, runCommand } from './commands';
import { installAutoRecovery, installCloseHandler, installWebFileDrop, offerRecovery, openExampleFromUrl, refreshRecent } from './files';
import { installKeyboard } from './keymap';

function PanelHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="panel-header">
      <span className="panel-title">{title}</span>
      <button className="icon-btn" title={`Hide ${title}`} aria-label={`Hide ${title}`} onClick={onClose}>
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}

/** Keeps the native menu, window title and edited marker in sync with the stores. */
function useDesktopSync() {
  useEffect(() => {
    const offCommand = desktop?.onCommand(runCommand);
    let lastMenu = '';
    let lastEdited: boolean | null = null;
    const sync = () => {
      const { doc, dirty } = useProject.getState();
      const name = doc ? doc.elements[doc.rootId]?.name || 'Untitled' : null;
      document.title = name ? `${name}${dirty && !isMacLike ? ' •' : ''} — GroundUML` : 'GroundUML';
      if (!desktop) return;
      const menu = computeMenuState();
      const key = JSON.stringify(menu);
      if (key !== lastMenu) {
        lastMenu = key;
        desktop.setMenuState(menu);
      }
      if (dirty !== lastEdited) {
        lastEdited = dirty;
        desktop.setDocumentEdited(dirty);
      }
    };
    sync();
    const unsubP = useProject.subscribe(sync);
    const unsubW = useWorkspace.subscribe((s, prev) => {
      // Pointer moves update the store every frame; they never affect menus.
      if (s.cursor !== prev.cursor && s.viewports === prev.viewports && s.layout === prev.layout) return;
      sync();
    });
    // Focus moving into or out of a text field changes what the Edit menu can do.
    const onFocus = () => queueMicrotask(sync);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onFocus);
    return () => {
      offCommand?.();
      unsubP();
      unsubW();
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onFocus);
    };
  }, []);
}

/** Return to the Select tool when the active diagram's palette lacks the current tool. */
function useToolConsistency() {
  const activeId = useWorkspace((s) => s.activeDiagramId);
  const type = useProject((s) => (activeId ? s.doc?.elements[activeId]?._type : undefined));
  useEffect(() => {
    const { activeTool, setTool } = useWorkspace.getState();
    if (UTILITY_TOOLS.some((t) => t.id === activeTool)) return;
    const inPalette = !!type && DIAGRAM_TYPE_MAP[type]?.palette.some((s) => s.tools.some((t) => t.id === activeTool));
    if (!inPalette) setTool('select');
  }, [type]);
}

export function App() {
  const layout = useWorkspace((s) => s.layout);
  const { togglePanel, setPanelSize } = useWorkspace.getState();
  const toolboxTitle = useToolboxTitle();
  const v = layout.visible;

  useDesktopSync();
  useToolConsistency();
  useEffect(() => installKeyboard(), []);
  useEffect(() => installCloseHandler(), []);
  useEffect(() => installAutoRecovery(), []);
  useEffect(() => installWebFileDrop(), []);
  // Drop selections and tabs that point at elements removed by undo or delete.
  useEffect(() => useProject.subscribe((s, prev) => { if (s.doc !== prev.doc) useWorkspace.getState().prune(s.doc); }), []);

  // The window starts hidden so it never flashes empty; show it once drawn.
  useEffect(() => { requestAnimationFrame(() => desktop?.ready()); }, []);

  // Start with an untitled project (as desktop modelling tools do), unless
  // there is unsaved work to recover from a previous session.
  useEffect(() => {
    let cancelled = false;
    void refreshRecent();
    void offerRecovery()
      .then((recovered) => recovered || openExampleFromUrl())
      .then((opened) => {
        if (!cancelled && !opened && !useProject.getState().doc) newProject();
      });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className={`app${isDesktop ? ' desktop' : ' web'}${isMacLike ? ' mac' : ''}`}>
      {!isDesktop && <MenuBar />}
      <Toolbar />
      <div className="main">
        {v.explorer && (
          <>
            <aside className="panel" style={{ width: layout.explorerWidth }} aria-label="Model Explorer">
              <PanelHeader title="Model Explorer" onClose={() => togglePanel('explorer')} />
              <div className="panel-body"><ModelExplorer /></div>
            </aside>
            <Splitter axis="x" direction={1} value={layout.explorerWidth} label="Resize Model Explorer"
              onChange={(w) => setPanelSize('explorerWidth', w)} onReset={() => setPanelSize('explorerWidth', DEFAULT_LAYOUT.explorerWidth)} />
          </>
        )}
        {v.toolbox && (
          <>
            <aside className="panel toolbox-panel" style={{ width: layout.toolboxWidth }} aria-label="Toolbox">
              <PanelHeader title={layout.toolboxWidth < 110 ? 'Tools' : toolboxTitle} onClose={() => togglePanel('toolbox')} />
              <div className="panel-body"><Toolbox /></div>
            </aside>
            <Splitter axis="x" direction={1} value={layout.toolboxWidth} label="Resize Toolbox"
              onChange={(w) => setPanelSize('toolboxWidth', w)} onReset={() => setPanelSize('toolboxWidth', DEFAULT_LAYOUT.toolboxWidth)} />
          </>
        )}
        <div className="center">
          <main className="center-main"><Workspace /></main>
          {v.bottom && (
            <>
              <Splitter axis="y" direction={-1} value={layout.bottomHeight} label="Resize Output panel"
                onChange={(h) => setPanelSize('bottomHeight', h)} onReset={() => setPanelSize('bottomHeight', DEFAULT_LAYOUT.bottomHeight)} />
              <section className="bottom" style={{ height: layout.bottomHeight }} aria-label="Output and validation">
                <BottomPanel />
              </section>
            </>
          )}
        </div>
        {v.inspector && (
          <>
            <Splitter axis="x" direction={-1} value={layout.inspectorWidth} label="Resize Properties"
              onChange={(w) => setPanelSize('inspectorWidth', w)} onReset={() => setPanelSize('inspectorWidth', DEFAULT_LAYOUT.inspectorWidth)} />
            <aside className="panel" style={{ width: layout.inspectorWidth }} aria-label="Properties">
              <PanelHeader title="Properties" onClose={() => togglePanel('inspector')} />
              <div className="panel-body"><Inspector /></div>
            </aside>
          </>
        )}
      </div>
      {v.statusBar && <StatusBar />}
      <Dialogs />
    </div>
  );
}
