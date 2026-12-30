# TigerMC Launcher v0.1 starter

This is a small Electron starter project used to test building a Windows `.exe` through GitHub Actions.

## Build without installing developer tools locally

1. Create a GitHub repository named `TigerMC-Launcher`.
2. Upload the contents of this folder to the repository root. Make sure `.github/workflows/build.yml` is included.
3. Open the repository's **Actions** tab.
4. Select **Build TigerMC Launcher** and click **Run workflow** (or push to `main`).
5. When the run finishes, open it and download the `TigerMC-Launcher-Windows` artifact.

The current app is only a visual test. It does not yet log in, download Minecraft, or connect to servers.
