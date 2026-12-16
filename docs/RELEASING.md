# Releasing GroundUML

## Checklist

1. Update `version` in `package.json` and `src-tauri/Cargo.toml`, and add an entry to `CHANGELOG.md`.
2. Run `npm run release:check`. It covers types, lint, the editor build, unit tests, the Rust tests and the end-to-end test.
3. Commit, then tag and push: `git tag v1.2.0 && git push origin main --tags`.
4. The **Release** workflow builds the installers and attaches them to a draft GitHub release:
   - macOS `.dmg` for Apple silicon and for Intel
   - Windows `-setup.exe` and `.msi`
   - Linux `.AppImage`, `.deb` and `.rpm`
5. Check the draft on the Releases page, then publish it. People download from there.

Build locally with `npm run build`. The installers for your own computer are written to `src-tauri/target/release/bundle/`.

## Code signing

Without certificates the builds still work, but users see warnings:
- **macOS:** the app is ad-hoc signed. People must click **Open Anyway** in System Settings ▸ Privacy & Security once.
- **Windows:** SmartScreen shows "More info ▸ Run anyway".

Add these repository secrets to sign the builds in CI:

| Platform | Secret | Value |
|---|---|---|
| macOS | `APPLE_CERTIFICATE` | base64 of a **Developer ID Application** `.p12` |
| macOS | `APPLE_CERTIFICATE_PASSWORD` | its password |
| macOS | `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Your Name (TEAMID)` |
| macOS | `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | for notarization (`APPLE_PASSWORD` is an app-specific password from appleid.apple.com) |
| Windows | `WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD` | base64 `.pfx` code-signing certificate and its password |

With the Apple secrets set, the app is signed with the hardened runtime, notarized, and the ticket is stapled.

## Security settings

- **Page permissions:** the page can only call GroundUML's own commands and listen for events (`src-tauri/capabilities/default.json`). It has no file-system, shell or network APIs.
- **File access:** the Rust shell only lets the page read or overwrite files the user chose. That means files picked in an Open or Save dialog, Open Recent, files opened through Finder or Explorer or on the command line, and the recovery file.
- **Page lockdown:** a strict Content-Security-Policy, frozen JavaScript prototypes, and no navigation away from the app.

## Auto-update

GroundUML does not update itself yet. Tauri's updater plugin can be added later. It needs a signing key pair, and the release workflow would then publish a `latest.json` file.

## The macOS installer window

The `.dmg` opens a styled window: the drafting-table background with an arrow from GroundUML to Applications. The release workflow builds it on the macOS runners with `scripts/make-dmg.sh`, and it replaces Tauri's plain `.dmg` in the release.

- **Design:** `build/dmg-background.svg`. After editing it, run `npm run dmg:background` to render the PNG and Retina TIFF.
- **Layout:** `build/dmg-settings.py` sets the window size and icon positions. Icons sit at (170, 196) and (490, 196), 112 px.
- **Build it locally:**

  ```bash
  npm run tauri build -- --target aarch64-apple-darwin --bundles app
  npm run dmg -- aarch64-apple-darwin
  ```

  The first run installs `dmgbuild` into `src-tauri/target/dmgbuild-venv`. The `.dmg` is written next to Tauri's, in `src-tauri/target/<target>/release/bundle/dmg/`.
