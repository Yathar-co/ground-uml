# GroundUML

A fast, lightweight desktop UML modelling application for macOS, Windows and
Linux. It reads and writes StarUML-compatible `.mdj` project files.

The native side is written in Rust ([Tauri](https://tauri.app)). The diagram
editor is React + TypeScript drawn as SVG in the system's own web view, so the
download is about 3 MB instead of the 100+ MB of a bundled browser.

**Website:** https://yathar-co.github.io/ground-uml/ — download links, docs, and the editor running in your browser.

## Download

Get the installer for your computer from the project's **Releases** page:

| Your computer | File |
|---|---|
| Mac with Apple silicon (M1 or newer) | `GroundUML_<version>_aarch64.dmg` |
| Mac with an Intel processor | `GroundUML_<version>_x64.dmg` |
| Windows 10 or 11 | `GroundUML_<version>_x64-setup.exe` |
| Linux | `GroundUML_<version>_amd64.AppImage`, or the `.deb` for Debian/Ubuntu |

**First launch on macOS:** until the app is signed with an Apple Developer ID,
macOS says it cannot check the app. Open **System Settings ▸ Privacy &
Security**, scroll down and click **Open Anyway** next to GroundUML (needed once).

**First launch on Windows:** until the installer is code-signed, SmartScreen may
show "Windows protected your PC". Click **More info ▸ Run anyway**.

Windows 10/11 already include the WebView2 runtime; if a machine lacks it, the
installer downloads it. Linux needs WebKitGTK 4.1 (preinstalled on current
Ubuntu, Fedora and Debian desktops).

## Build from source

Needs Node.js 22+ and Rust (via [rustup](https://rustup.rs)). On Linux, also the
[Tauri system packages](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run dev        # the desktop app with live reload
npm run dev:web    # the editor alone in a browser (menu bar drawn in the window)
npm run build      # installers for this computer, in src-tauri/target/release/bundle/
```

## Website

The website (`site/`) and the browser version of the editor are published to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`.

```bash
npm run build:site      # builds everything into _site/
npm run site:images     # re-renders the screenshot and social preview from the real editor
npm run site:example    # regenerates the example project (site/examples/library.mdj)
```

To host it on Netlify instead, connect the repository: `netlify.toml` sets the build command, publish folder and Node version, and no environment variables are needed. The site's address comes from Netlify's own `URL`; set `SITE_URL` to override it.

Pages in `site/*.html` share a head, header and footer from `site/partials/`. The Docs page's keyboard shortcut tables are generated from `shared/commands.ts`.

## Test

```bash
npm test             # editor unit tests: model, notation, commands, MDJ reader/writer, robustness
npm run test:rust    # Rust shell tests: file access rules, atomic saves, recovery, menus, PDF export
npm run test:e2e     # drives the built editor in WebKit like a user (about 65 checks)
npm run lint         # ESLint, including React's rules of hooks
npm run release:check   # all of the above
```

Set `GROUNDUML_MDJ_SAMPLES` to a folder of real StarUML `.mdj` files:

- `npm test` then checks that each file reads and writes back to identical JSON.
- `npm run test:e2e` opens one of them and renders it.

## Troubleshooting

Help ▸ Show Log Files opens the log folder:
- `~/Library/Application Support/app.grounduml.desktop/logs` on macOS
- `%APPDATA%\app.grounduml.desktop\logs` on Windows
- `~/.local/share/app.grounduml.desktop/logs` on Linux

Unsaved work is kept in `recovery/autosave.json` in the same folder and offered
again on the next launch.

## Features

**Diagrams.** All 13 diagram types are supported: Class, Package, Object, Composite Structure, Component, Deployment, Use Case, Sequence, Communication, Activity, State Machine, Timing and Interaction Overview. Every toolbox tool creates a real model element or relationship.

**Advanced modelling.**
- Generic classes with template parameters, constraints, tagged values, and `{readOnly}` / `{ordered}` / `{unique}` / `{id}` / `{query}` property strings.
- Association classes, primitive types, signals, and ball-and-socket interfaces.
- Composite and orthogonal states with entry/do/exit behaviours, fork and join, entry and exit points, deep history and terminate.
- Send-signal, accept-event and time-event actions, input and output pins, central buffers and data stores.
- Sequence diagrams draw activation bars automatically.
- Try it in the browser with the advanced example: <https://yathar-co.github.io/ground-uml/app/?example=advanced>.

**Editing.**
- Create elements by clicking or dragging on the canvas with a tool, or by dragging a tool from the toolbox.
- Drag an existing element from the explorer onto a diagram to show it there.
- Connect elements by dragging. Invalid connections are refused, with a reason in the Output log.
- Edit in place by double-clicking a name, attribute, operation, message or note. Attributes and operations accept UML text such as `- id: Long` and `+ total(tax: Real): Money`.
- Move, resize, nudge with the arrow keys, and select with a marquee or Shift/⌘-click.
- Align, distribute, make same size, and change z-order.
- Set fill and line colours, and switch connectors between rectilinear and oblique.
- Use the grid with snapping, zoom and pan, and zoom to fit.

**Model.**
- The Model Explorer can rename, delete, add elements, features and diagrams, and move elements by dragging them onto packages.
- The Properties inspector edits names, stereotypes, visibility, abstract/static flags, attributes, operations with parameters, literals, association ends (role, multiplicity, navigability, aggregation), message kinds, guards, triggers and effects, styles and documentation.
- Validation (F9) checks names, duplicates, relationship ends, multiplicities, generalization cycles and structural integrity, plus UML rules: leaf classes, composition multiplicity, unguarded decisions, fork/join flows, abstract instances and template parameters.

**History and clipboard.**
- Undo and redo cover every model change, and the menu names the change being undone.
- Cut, copy, paste and duplicate copy the model elements with their features.

**Files.**
- New, Open, Open Recent, Save and Save As, with atomic writes.
- Import of `.mdj` fragments.
- Prompts for unsaved changes when creating a new project, opening another or closing.
- Auto-recovery after a crash, and files opened from Finder, Explorer or the Dock.

**Export.** PNG (2×), SVG, PDF (sized to the diagram), the model as JSON, and `.mdj`.

## StarUML compatibility

- **Reading.** `.mdj` files are read as a tree of `_type`/`_id`/`_parent` elements with `{"$ref"}` references. Fields GroundUML does not use are kept and written back unchanged.
- **Writing.** GroundUML adds the sub-views StarUML expects: name and feature compartments, edge and node labels, and lifeline line parts.
- **Testing.** Round-trips were checked against real StarUML projects.

**Known limitation:** StarUML has no timing-diagram model. Timing diagrams are saved with a GroundUML-specific encoding (`timingStates`/`timingTimeline`). StarUML keeps that data when it saves the file, but cannot draw it.
