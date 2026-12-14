import { beforeEach, describe, expect, it } from 'vitest';
import { COMMANDS } from '../shared/commands';
import { buildMenuTemplate, collectMenuCommands } from '../shared/menu';
import { computeMenuState, hasHandler, isEnabled, runCommand } from '../src/app/commands';
import { formatAccelerator, matchesAccelerator, parseAccelerator } from '../src/app/keymap';
import { useProject } from '../src/store/projectStore';
import { useWorkspace } from '../src/store/workspaceStore';

describe('menu and command catalogue', () => {
  for (const platform of ['darwin', 'win32', 'linux', 'web'] as const) {
    it(`every ${platform} menu command exists and has a handler (or is marked pending)`, () => {
      const ids = collectMenuCommands(buildMenuTemplate(platform, { dev: true }));
      expect(ids.length).toBeGreaterThan(40);
      for (const id of ids) {
        expect(COMMANDS[id], id).toBeDefined();
        if (!COMMANDS[id].pending) expect(hasHandler(id), id).toBe(true);
      }
    });
  }

  it('has the eight top-level menus in order', () => {
    const labels = buildMenuTemplate('win32').map((m) => (m.kind === 'submenu' ? m.label : ''));
    expect(labels).toEqual(['File', 'Edit', 'Format', 'Model', 'Diagram', 'Tools', 'Window', 'Help']);
    expect(buildMenuTemplate('darwin')[0]).toMatchObject({ label: 'GroundUML' });
  });

  it('never assigns one accelerator to two commands', () => {
    const seen = new Map<string, string>();
    for (const def of Object.values(COMMANDS)) {
      if (!def.accelerator) continue;
      expect(seen.get(def.accelerator), `${def.id} vs ${seen.get(def.accelerator)}`).toBeUndefined();
      seen.set(def.accelerator, def.id);
    }
  });
});

describe('command execution', () => {
  beforeEach(() => {
    useProject.getState().closeProject();
    useWorkspace.getState().resetWorkspace();
  });

  it('creates a project, adds diagrams, zooms and toggles panels', () => {
    expect(isEnabled('file.closeProject')).toBe(false);
    runCommand('file.newProject');
    const doc = useProject.getState().doc!;
    expect(doc).toBeTruthy();
    const ws = useWorkspace.getState();
    expect(ws.openTabs).toHaveLength(1);

    runCommand('model.addDiagram:UMLSequenceDiagram');
    const s = useWorkspace.getState();
    expect(s.openTabs).toHaveLength(2);
    expect(useProject.getState().doc!.elements[s.activeDiagramId!]._type).toBe('UMLSequenceDiagram');
    expect(useProject.getState().dirty).toBe(true);

    useWorkspace.getState().setCanvasSize({ width: 800, height: 600 });
    runCommand('diagram.zoomIn');
    expect(useWorkspace.getState().viewports[s.activeDiagramId!].zoom).toBe(1.25);
    runCommand('diagram.zoomReset');
    expect(useWorkspace.getState().viewports[s.activeDiagramId!].zoom).toBe(1);

    const before = useWorkspace.getState().layout.visible.inspector;
    runCommand('window.toggleInspector');
    expect(useWorkspace.getState().layout.visible.inspector).toBe(!before);
    expect(computeMenuState().checked['window.toggleInspector']).toBe(!before);

    runCommand('diagram.prevTab');
    expect(useWorkspace.getState().activeDiagramId).toBe(s.openTabs[0]);
    runCommand('diagram.closeTab');
    expect(useWorkspace.getState().openTabs).toHaveLength(1);
  });

  it('enables file and history commands from the project state', () => {
    runCommand('file.newProject');
    const state = computeMenuState();
    expect(state.enabled['file.save']).toBe(true);
    expect(state.enabled['file.openProject']).toBe(true);
    expect(state.enabled['edit.undo']).toBe(false);
    runCommand('model.addDiagram:UMLUseCaseDiagram');
    expect(computeMenuState().enabled['edit.undo']).toBe(true);
    expect(computeMenuState().labels?.['edit.undo']).toBe('Undo Add Use Case Diagram');
  });

  it('deletes from the model immediately and restores with undo', () => {
    runCommand('file.newProject');
    const id = useWorkspace.getState().activeDiagramId!;
    useWorkspace.getState().select([id]);
    runCommand('model.delete');
    expect(useProject.getState().doc!.elements[id]).toBeUndefined();
    expect(useWorkspace.getState().openTabs).toEqual([]);
    runCommand('edit.undo');
    expect(useProject.getState().doc!.elements[id]).toBeDefined();
    expect(useProject.getState().dirty).toBe(false);
    runCommand('edit.redo');
    expect(useProject.getState().doc!.elements[id]).toBeUndefined();
  });

  it('creates, connects, copies and pastes elements on the active diagram', async () => {
    const { createNodeAt, connectViews, selectViews, copySelection, paste, align } = await import('../src/app/editing');
    runCommand('file.newProject');
    const a = createNodeAt('UMLClass', { x: 0, y: 0 })!;
    const b = createNodeAt('UMLClass', { x: 300, y: 40 })!;
    const doc1 = useProject.getState().doc!;
    expect(doc1.elements[a]._type).toBe('UMLClassView');
    expect(useWorkspace.getState().inlineEdit).toEqual({ viewId: b, target: 'name' });
    const edge = connectViews('UMLGeneralization', a, b)!;
    expect(useProject.getState().doc!.elements[edge]._type).toBe('UMLGeneralizationView');
    // A realization must target an interface: rejected with a message, nothing created.
    const before = useProject.getState().doc;
    expect(connectViews('UMLInterfaceRealization', a, b)).toBeNull();
    expect(useProject.getState().doc).toBe(before);
    expect(useWorkspace.getState().output.at(-1)?.text).toMatch(/interface/i);

    selectViews([a, b]);
    align('top');
    const d2 = useProject.getState().doc!;
    expect(d2.elements[a].top).toBe(d2.elements[b].top);

    selectViews([a, b, edge]);
    expect(copySelection()).toBe(true);
    const countBefore = Object.keys(useProject.getState().doc!.elements).length;
    paste();
    const d3 = useProject.getState().doc!;
    expect(Object.keys(d3.elements).length).toBeGreaterThan(countBefore);
    const pasted = useWorkspace.getState().selectedViews;
    expect(pasted).toHaveLength(3);
    const pastedEdge = pasted.map((id) => d3.elements[id]).find((v) => v._type === 'UMLGeneralizationView')!;
    // The pasted edge connects the pasted classes, not the originals.
    expect(pasted).toContain(pastedEdge.tail.$ref);
    expect(pasted).toContain(pastedEdge.head.$ref);
    const gen = d3.elements[pastedEdge.model.$ref];
    expect(gen.source.$ref).not.toBe(d3.elements[a].model.$ref);
  });
});

describe('accelerators', () => {
  const ev = (code: string, mods: Partial<KeyboardEvent> = {}) =>
    ({ code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent;

  it('parses and matches CmdOrCtrl per platform', () => {
    expect(parseAccelerator('CmdOrCtrl+Shift+S')).toMatchObject({ code: 'KeyS', primary: true, shift: true });
    expect(matchesAccelerator(ev('KeyS', { metaKey: true, shiftKey: true }), 'CmdOrCtrl+Shift+S', true)).toBe(true);
    expect(matchesAccelerator(ev('KeyS', { ctrlKey: true, shiftKey: true }), 'CmdOrCtrl+Shift+S', false)).toBe(true);
    expect(matchesAccelerator(ev('KeyS', { ctrlKey: true }), 'CmdOrCtrl+Shift+S', false)).toBe(false);
    expect(matchesAccelerator(ev('Equal', { metaKey: true }), 'CmdOrCtrl+=', true)).toBe(true);
    expect(matchesAccelerator(ev('F2'), 'F2', true)).toBe(true);
  });

  it('formats accelerators for display', () => {
    expect(formatAccelerator('CmdOrCtrl+Shift+S', true)).toBe('⇧⌘S');
    expect(formatAccelerator('CmdOrCtrl+Shift+S', false)).toBe('Ctrl+Shift+S');
    expect(formatAccelerator('Alt+CmdOrCtrl+1', true)).toBe('⌥⌘1');
    expect(formatAccelerator('CmdOrCtrl+=', false)).toBe('Ctrl+=');
  });
});
