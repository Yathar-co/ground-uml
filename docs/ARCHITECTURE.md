# GroundUML architecture

GroundUML is an Electron + React + TypeScript desktop application. Diagrams are
rendered as SVG and state lives in Zustand stores. The code is split into seven
layers so that each area can change without rewriting the others.

```
grounduml/
├── electron/            1. Desktop shell (main process)
│   ├── main.ts             window lifecycle, file access, IPC validation, crash handling
│   ├── log.ts              rotating log file (Help ▸ Show Log Files)
│   ├── menu.ts             native menu built from shared/menu.ts
│   └── preload.ts          narrow typed bridge (window.groundUML)
├── shared/              Contracts used by both processes
│   ├── commands.ts         command catalogue: ids, labels, accelerators, pending status
│   ├── menu.ts             declarative menu tree (File … Help), per platform
│   ├── diagramTypes.ts     13 UML diagram kinds and their toolbox palettes
│   └── ipc.ts              IPC channel names and the DesktopBridge interface
└── src/                 Renderer
    ├── model/           3. UML model engine
    │   ├── core.ts         flat element map, containment, refs, cascade delete, cloning
    │   ├── kinds.ts        tool → element/view kinds, connection rules
    │   ├── project.ts      projects, diagrams, node/edge creation, features
    │   ├── notation.ts     UML text: attributes, operations, labels
    │   └── validation.ts   model checks (F9)
    ├── diagram/         2. Diagram rendering engine
    │   ├── layout.ts       shapes, compartments, text measurement, editable regions
    │   ├── edges.ts        connector routing, arrowheads, labels
    │   ├── render.tsx      pure SVG renderer shared by the canvas and exports
    │   └── DiagramCanvas   interaction: tools, drag, resize, connect, in-place edit
    ├── store/              projectStore (document + undo history), workspaceStore (view/UI state)
    ├── app/             7. Command layer: commands, editing, files, keymap, App shell
    ├── ui/              4. User interface: toolbar, explorer, toolbox, inspector, panels, dialogs
    ├── shell/              bridge to the desktop shell (browser fallback included)
    ├── serialization/   5. MDJ reader/writer (mdj.ts)
    └── export/          6. PNG / SVG / PDF / JSON / MDJ export
```

## Key decisions

**One command path.** Native menu items, toolbar buttons, context menus and
shortcuts all call `runCommand(id)` (`src/app/commands.ts`). The main process
does not contain any behaviour. It forwards the clicked command id over IPC.
The renderer sends back the enabled and checked state of each item, so the
native menu always reflects the app state.

**One menu definition.** `shared/menu.ts` defines the menu tree once. Electron
builds the native OS menu from it. In a plain browser (`npm run dev:web`) the
renderer draws the same tree as an in-window menu bar. A unit test checks that
every menu command has a handler, unless the command is marked as pending.

**No fake features.** A command can carry a `pending` reason, which keeps it
disabled with an explanatory tooltip. No command is pending today; a unit test
checks that every menu command has a handler.

**MDJ-shaped model.** Elements live in a flat map and use the `.mdj` field names
(`_id`, `_type`, `_parent`, `ownedElements`). Diagram `_type` values match the
StarUML type names (`UMLClassDiagram`, `UMLStatechartDiagram`, …). Ids are
base64-encoded 16-byte values, the same shape as `.mdj` ids. The serializer
nests this map into the file's tree (and flattens it on read) instead of
translating between two models. Unknown fields survive a round trip, and on
save `prepareForExport` adds the sub-views StarUML expects (compartments,
labels, lifeline line parts).

**Immutable model operations.** Every model function returns a new document
that shares unchanged elements. All edits go through
`useProject.apply(label, fn)`, so undo/redo is a stack of snapshots (with
coalescing for typing) and the menu can name the change. Dirty state is
`doc !== savedDoc`.

**One renderer.** `render.tsx` draws a diagram from the document alone. The
canvas adds interaction overlays on top; exports render the same component to
static markup, so PNG/SVG/PDF match the screen.

**Files.** Saves are atomic (temp file + rename) in the main process. Unsaved
work is written to a recovery file after a short pause and offered on the
next launch. Closing, New and Open ask about unsaved changes.

**Model and view separated.** `projectStore` holds only what is saved.
`workspaceStore` holds tabs, viewports, tools, layout and logs. Layout and grid
preferences persist in localStorage.

**Security.** The renderer runs with `contextIsolation`, `sandbox` and no Node
integration, and packaged builds use a strict CSP. The window is not allowed to
navigate away, and external links open in the browser.

## Milestones

| Phase | Scope | Status |
|---|---|---|
| 1 | Desktop shell, layout, menus, toolbar, panels, canvas | Done |
| 2 | UML model engine + diagram views & rendering | Done |
| 3 | Toolbox placement, drag & drop, connectors, in-place editing | Done |
| 4 | Full properties inspector, explorer, multi-diagram projects | Done |
| 5 | Undo/redo, clipboard, multi-select, align/distribute | Done |
| 6 | MDJ serialization, open/save/save as, recent files, auto-recovery | Done |
| 7 | PNG/SVG/PDF/JSON/MDJ export | Done |
| 8 | Unit + end-to-end tests, app icon, packaging | Done |

## Testing

- `tests/*.test.ts` (Vitest) covers the model core, notation parsing,
  validation, history, commands and accelerators, and the MDJ reader/writer.
  With `GROUNDUML_MDJ_SAMPLES` set, real StarUML files must re-nest
  byte-for-byte after reading.
- `scripts/smoke.mjs` launches the built app with Playwright. It drives the
  native menus, toolbox, canvas, inspector, save/open, export, recovery after a
  forced kill, and the close prompt. It uses a throwaway profile set through
  `GROUNDUML_USER_DATA`.
