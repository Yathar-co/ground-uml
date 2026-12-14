# Releasing GroundUML

## Checklist

1. Update `version` in `package.json` and add an entry to `CHANGELOG.md`.
2. Run `npm run release:check` (types, lint, build, unit tests, end-to-end smoke test).
3. Commit, then tag and push: `git tag v1.0.0 && git push --tags`.
4. The **Release** workflow builds macOS, Windows and Linux installers and
   attaches them to a draft GitHub release. Check the files, then publish it.

## Code signing

Without certificates the builds still work, but users see warnings:
macOS Gatekeeper blocks a non-notarized app downloaded from the internet,
and Windows SmartScreen warns about an unsigned installer.

Add these repository secrets to sign in CI (or set them as environment
variables for a local `npm run dist:*`):

| Platform | Secret | Value |
|---|---|---|
| macOS | `CSC_LINK` | base64 of a **Developer ID Application** `.p12` |
| macOS | `CSC_KEY_PASSWORD` | its password |
| macOS | `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | notarization (an app-specific password from appleid.apple.com) |
| Windows | `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | base64 `.pfx` code-signing certificate and password |

With the Apple variables set, electron-builder notarizes the app and staples the ticket automatically.

macOS builds use the hardened runtime with one entitlement
(`com.apple.security.cs.allow-jit`, required by V8), in `build/entitlements.mac.plist`.

## Security settings in packaged builds

- **Electron fuses:** `runAsNode`, `NODE_OPTIONS` and `--inspect` are disabled. The app only loads from its `app.asar`, whose integrity is checked at startup.
- **Renderer:** `contextIsolation`, `sandbox`, no Node integration, and a strict Content-Security-Policy. Navigation and new windows are blocked.
- **IPC from the page:**
  - Only accepted from the app's own page, with every argument type-checked.
  - The page can only read or overwrite files the user chose. That means files picked in an Open/Save dialog, Open Recent, Finder/Explorer, the command line, or the recovery file.
- **PDF export:** renders in a hidden window with JavaScript off and a CSP that blocks all network access.

## Linux `.deb`

The deb target needs a project homepage. Add `"homepage": "https://…"` to
`package.json` and add `{ "target": "deb", "arch": ["x64", "arm64"] }` to `build.linux.target`.

## Auto-update

GroundUML does not update itself. The release builds include the `.blockmap`
files that `electron-updater` needs, so it can be added later with a publish
target.
