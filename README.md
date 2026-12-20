# draw.io for SilverBullet 3

[![Build and publish](https://github.com/Vlom4sTer/silverbullet-drawio/actions/workflows/publish.yml/badge.svg?branch=main)](https://github.com/Vlom4sTer/silverbullet-drawio/actions/workflows/publish.yml)

Open, edit and review diagrams in a SilverBullet space. The plug includes the draw.io editor, shape libraries, images, styles, English UI and math renderer. The default editor runs locally in the browser without a CDN or a separate draw.io server.

## Install on an intranet

1. [Download the latest tested drawio.plug.js](https://github.com/Vlom4sTer/silverbullet-drawio/releases/download/edge/drawio.plug.js) and copy it to `Library/Vlom4sTer/drawio.plug.js` inside the space. Replace any previous copy so only one plug registers the `.drawio` editor.
2. Remove any existing `drawio.editorUrl` override to use the bundled editor. An explicit override still sends live diagrams to that editor.
3. Reload SilverBullet after the file syncs, or run **Plugs: Reload**.

The compiled plug is the only required file. To keep a library page alongside it, copy [PLUG.md](PLUG.md) to `Library/Vlom4sTer/silverbullet-drawio.md`. The compiled file is about 22 MB. No build tools or Internet access are required on the SilverBullet server.

The bundled editor blocks network resources. Embed images directly in diagrams. Remote images, web fonts and cloud integrations are unavailable. SilverBullet still needs access to its own server for syncing and revision queries.

## Use

- In a Markdown page, type `/drawio` or run **Draw.io: Create diagram**. Enter a name to create a `.drawio` file and insert an editable widget.
- Open a `.drawio` file from **Navigate: Tree** to edit it full screen. Select another file in the tree to switch diagrams. SilverBullet handles document saves.
- Use **Draw.io: Create SVG/PNG diagram** for an image attachment. Use **Draw.io: Edit diagram** to edit linked diagrams such as `![Flow](Flow.drawio.png)`. SVG and PNG files must contain embedded draw.io data.

To show an existing diagram in a widget, use its path from the space root.

````markdown
```drawio
url:Projects/Flow.drawio
```
````

### Review revisions

Open the **.drawio file** from the tree, then run **Revision: Diagram History** in the command palette (Ctrl+/ or Cmd+/). Choose a revision to view it read-only. **Close** returns to the live diagram. The picker includes uncommitted changes when available and can load older revisions.

This uses SilverBullet's Git-backed history. Enable managed or unmanaged revisions for the space and sign in with access to revisions. History previews always use the bundled editor. They do not restore or overwrite files. Markdown pages retain their own **Revision: Page History** command.

## Develop

Use Node.js 24.5 or later, npm and tar. The build uses the SilverBullet 3 npm compiler. The first build downloads the pinned draw.io source archive from GitHub and verifies its SHA-256. For an offline rebuild, retain `node_modules` and `.cache/drawio-<version>.tar.gz` for the version recorded in [drawio.lock.json](drawio.lock.json).

```sh
npm ci
npm run check
npm test
npm run build
npm run test:browser
```

The browser tests run the bundled editor with networking disabled. Set `CHROMIUM_PATH` if Chromium is installed somewhere other than `/usr/bin/chromium`. Rebuild and copy the generated `drawio.plug.js` after source changes.

## Automatic builds

[GitHub Actions](https://github.com/Vlom4sTer/silverbullet-drawio/actions/workflows/publish.yml) builds on every push, on pull requests, manual runs and daily at 04:23 UTC. Each run checks the latest stable GitHub release of draw.io, runs the tests and uploads the tested files as a workflow artifact. Only successful builds on `main` can update the rolling `edge` release. When draw.io advances, the workflow also commits the version, checksum, license and rebuilt plug to `main`. Scheduled runs leave an up-to-date release alone.

Run `npm run build:latest` to try the same upgrade locally. It downloads a new upstream version from GitHub, checks the archive's version and records its SHA-256 for subsequent pinned builds. Run `npm run test:browser` before distributing the result.

On a fork, enable workflows in the Actions tab and use **Run workflow** on `main` to start the first build. GitHub may disable schedules on public repositories after 60 days of inactivity.

## Licensing

The plug code is [MIT licensed](LICENSE). The bundled [draw.io](https://github.com/jgraph/drawio) distribution is subject to [Apache 2.0 and additional icon and stencil terms](assets/drawio-LICENSE.txt).
