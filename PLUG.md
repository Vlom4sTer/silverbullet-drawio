---
name: Library/Vlom4sTer/silverbullet-drawio
tags: meta/library
files:
  - drawio.plug.js
---
# draw.io for SilverBullet 3

Type `/drawio` on a Markdown page to create a diagram widget, or open a `.drawio` file from **Navigate: Tree** to edit it full screen. Select another diagram in the tree to switch files.

Use **Draw.io: Create SVG/PNG diagram** to create an image attachment. **Draw.io: Edit diagram** edits diagrams linked from the current page, including SVG and PNG images with embedded draw.io data.

To review an older version, open the `.drawio` file and run **Revision: Diagram History**. Choose a revision to preview it read-only. **Close** returns to your live diagram. This requires access to SilverBullet revisions for the space.

The bundled editor works without a CDN. Remove any `drawio.editorUrl` override to use it, and embed images directly in diagrams.
