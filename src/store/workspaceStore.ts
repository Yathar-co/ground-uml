// Workspace store: everything about how the project is being viewed and
// edited — open diagram tabs, per-diagram viewports, the active tool, grid
// settings, panel layout, output log and validation results.
//
// Layout and grid preferences persist across sessions (localStorage).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_VIEWPORT, type Point, type Viewport } from '../diagram/viewport';
import type { ValidationIssue } from '../model/validation';
import type { Doc } from '../model/core';

export type LogLevel = 'info' | 'warn' | 'error';
export interface LogEntry { id: number; time: number; level: LogLevel; text: string }

export type BottomTab = 'output' | 'validation';
export type PanelKey = 'explorer' | 'toolbox' | 'inspector' | 'bottom' | 'statusBar';

export interface Layout {
  visible: Record<PanelKey, boolean>;
  explorerWidth: number;
  toolboxWidth: number;
  inspectorWidth: number;
  bottomHeight: number;
  bottomTab: BottomTab;
}

export const DEFAULT_LAYOUT: Layout = {
  visible: { explorer: true, toolbox: true, inspector: true, bottom: true, statusBar: true },
  explorerWidth: 240,
  toolboxWidth: 168,
  inspectorWidth: 280,
  bottomHeight: 150,
  bottomTab: 'output',
};

export const PANEL_LIMITS = {
  explorerWidth: [160, 480],
  toolboxWidth: [44, 320],
  inspectorWidth: [200, 520],
  bottomHeight: [80, 480],
} as const;

export interface GridSettings { visible: boolean; snap: boolean; size: number }

export interface InlineEdit {
  viewId: string;
  /** name: element name · text: note/text body · row: an attribute/operation/literal/slot line */
  target: 'name' | 'text' | 'row';
  rowId?: string;
}

export type DialogState =
  | { kind: 'about' }
  | { kind: 'shortcuts' }
  | { kind: 'confirm'; title: string; message: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void; secondaryLabel?: string; onSecondary?: () => void; onCancel?: () => void }
  | null;

interface WorkspaceState {
  openTabs: string[];
  activeDiagramId: string | null;
  viewports: Record<string, Viewport>;
  /** Selected model element ids (explorer / later canvas). */
  selection: string[];
  /** Recently opened project files (desktop only). */
  recent: string[];
  setRecent(paths: string[]): void;
  /** Views selected on the active diagram's canvas. */
  selectedViews: string[];
  /** Element currently being renamed inline in the explorer. */
  renamingId: string | null;
  /** In-place editor open on the canvas. */
  inlineEdit: InlineEdit | null;
  activeTool: string;
  /** Keep a creation tool active after use instead of returning to Select. */
  toolLocked: boolean;
  grid: GridSettings;
  layout: Layout;
  cursor: Point | null;
  canvasSize: { width: number; height: number };
  output: LogEntry[];
  validation: { issues: ValidationIssue[]; ranAt: number | null };
  dialog: DialogState;

  // Tabs & viewports
  openDiagram(id: string): void;
  closeDiagram(id: string): void;
  closeDiagrams(ids: string[]): void;
  activateTab(offset: 1 | -1): void;
  setViewport(id: string, vp: Viewport): void;
  resetWorkspace(): void;

  // Selection & tools
  select(ids: string[]): void;
  /** Canvas selection: the views and the model elements they show. */
  selectViews(viewIds: string[], elementIds: string[]): void;
  setInlineEdit(edit: InlineEdit | null): void;
  /** Drops references to elements that no longer exist (after undo, delete, load). */
  prune(doc: Doc | null): void;
  setRenaming(id: string | null): void;
  setTool(tool: string, locked?: boolean): void;

  // Grid & layout
  setGrid(patch: Partial<GridSettings>): void;
  togglePanel(key: PanelKey): void;
  setPanelSize(key: keyof typeof PANEL_LIMITS, size: number): void;
  setBottomTab(tab: BottomTab): void;
  resetLayout(): void;

  // Status & logs
  setCursor(p: Point | null): void;
  setCanvasSize(size: { width: number; height: number }): void;
  log(text: string, level?: LogLevel): void;
  clearOutput(): void;
  setValidation(issues: ValidationIssue[]): void;
  openDialog(d: DialogState): void;
}

let logSeq = 0;
const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

export const useWorkspace = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      openTabs: [],
      activeDiagramId: null,
      viewports: {},
      selection: [],
      selectedViews: [],
      recent: [],
      setRecent(paths) {
        set({ recent: paths });
      },
      renamingId: null,
      inlineEdit: null,
      activeTool: 'select',
      toolLocked: false,
      grid: { visible: true, snap: true, size: 10 },
      layout: DEFAULT_LAYOUT,
      cursor: null,
      canvasSize: { width: 0, height: 0 },
      output: [],
      validation: { issues: [], ranAt: null },
      dialog: null,

      openDiagram(id) {
        const { openTabs, viewports } = get();
        set({
          openTabs: openTabs.includes(id) ? openTabs : [...openTabs, id],
          activeDiagramId: id,
          viewports: viewports[id] ? viewports : { ...viewports, [id]: DEFAULT_VIEWPORT },
          cursor: null,
          selectedViews: get().activeDiagramId === id ? get().selectedViews : [],
          inlineEdit: null,
        });
      },

      closeDiagram(id) {
        get().closeDiagrams([id]);
      },

      closeDiagrams(ids) {
        const { openTabs, activeDiagramId } = get();
        const remaining = openTabs.filter((t) => !ids.includes(t));
        let active = activeDiagramId;
        if (active && ids.includes(active)) {
          // Activate the neighbour of the closed tab, as editors usually do.
          const idx = openTabs.indexOf(active);
          active = remaining[Math.min(idx, remaining.length - 1)] ?? null;
        }
        set({ openTabs: remaining, activeDiagramId: active, cursor: active ? get().cursor : null, selectedViews: active === activeDiagramId ? get().selectedViews : [], inlineEdit: null });
      },

      activateTab(offset) {
        const { openTabs, activeDiagramId } = get();
        if (openTabs.length < 2 || !activeDiagramId) return;
        const idx = openTabs.indexOf(activeDiagramId);
        set({ activeDiagramId: openTabs[(idx + offset + openTabs.length) % openTabs.length], selectedViews: [], inlineEdit: null });
      },

      setViewport(id, vp) {
        set({ viewports: { ...get().viewports, [id]: vp } });
      },

      resetWorkspace() {
        set({
          openTabs: [], activeDiagramId: null, viewports: {}, selection: [], selectedViews: [], renamingId: null, inlineEdit: null,
          activeTool: 'select', toolLocked: false, cursor: null, validation: { issues: [], ranAt: null },
        });
      },

      select(ids) {
        set({ selection: ids, selectedViews: [] });
      },
      selectViews(viewIds, elementIds) {
        set({ selectedViews: viewIds, selection: elementIds });
      },
      setInlineEdit(edit) {
        set({ inlineEdit: edit });
      },
      prune(doc) {
        const s = get();
        if (!doc) return;
        const has = (id: string) => !!doc.elements[id];
        const openTabs = s.openTabs.filter(has);
        const patch: Partial<WorkspaceState> = {};
        if (openTabs.length !== s.openTabs.length) {
          patch.openTabs = openTabs;
          if (s.activeDiagramId && !has(s.activeDiagramId)) patch.activeDiagramId = openTabs[openTabs.length - 1] ?? null;
        }
        if (!s.selection.every(has)) patch.selection = s.selection.filter(has);
        if (!s.selectedViews.every(has)) patch.selectedViews = s.selectedViews.filter(has);
        if (s.inlineEdit && !has(s.inlineEdit.viewId)) patch.inlineEdit = null;
        if (s.renamingId && !has(s.renamingId)) patch.renamingId = null;
        if (Object.keys(patch).length) set(patch);
      },
      setRenaming(id) {
        set({ renamingId: id });
      },
      setTool(tool, locked = false) {
        set({ activeTool: tool, toolLocked: tool === 'select' || tool === 'hand' ? false : locked });
      },

      setGrid(patch) {
        set({ grid: { ...get().grid, ...patch } });
      },
      togglePanel(key) {
        const layout = get().layout;
        set({ layout: { ...layout, visible: { ...layout.visible, [key]: !layout.visible[key] } } });
      },
      setPanelSize(key, size) {
        set({ layout: { ...get().layout, [key]: clamp(Math.round(size), PANEL_LIMITS[key]) } });
      },
      setBottomTab(tab) {
        const layout = get().layout;
        set({ layout: { ...layout, bottomTab: tab, visible: { ...layout.visible, bottom: true } } });
      },
      resetLayout() {
        set({ layout: DEFAULT_LAYOUT });
      },

      setCursor(p) {
        set({ cursor: p });
      },
      setCanvasSize(size) {
        set({ canvasSize: size });
      },
      log(text, level = 'info') {
        const entry: LogEntry = { id: ++logSeq, time: Date.now(), level, text };
        // Keep the log bounded so long sessions don't grow memory unbounded.
        set({ output: [...get().output.slice(-499), entry] });
      },
      clearOutput() {
        set({ output: [] });
      },
      setValidation(issues) {
        set({ validation: { issues, ranAt: Date.now() } });
      },
      openDialog(dialog) {
        set({ dialog });
      },
    }),
    {
      name: 'grounduml.workspace',
      version: 1,
      partialize: (s) => ({ layout: s.layout, grid: s.grid }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<WorkspaceState, 'layout' | 'grid'>>;
        return {
          ...current,
          grid: { ...current.grid, ...p.grid },
          layout: { ...DEFAULT_LAYOUT, ...p.layout, visible: { ...DEFAULT_LAYOUT.visible, ...p.layout?.visible } },
        };
      },
    },
  ),
);
