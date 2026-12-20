import { asset, system } from "@silverbulletmd/silverbullet/syscalls";

type Frame =
  | { mode: "document" }
  | { mode: "widget" | "attachment"; path: string }
  | { mode: "history"; path: string; xml: string; title: string };

export async function createFrame(options: Frame) {
  const source = await asset.readAsset("drawio", "assets/drawioframe.js");
  // Keep explicitly configured self-hosted embeds. Never send revisions to them.
  const editorUrl = options.mode === "history"
    ? undefined
    : (await system.getConfig("drawio", {}))?.editorUrl;
  const params = JSON.stringify({ ...options, editorUrl }).replaceAll("<", "\\u003c");
  const script = `(${source})(${params});`;
  const modal = options.mode === "attachment" || options.mode === "history";
  const html = `
    <style>
      html,body { height:${options.mode === "widget" ? "auto" : "100%"}; margin:0; overflow:hidden }
      #drawio {
        display:flex; flex-direction:column; height:${options.mode === "widget" ? "500px" : "100%"};
        color-scheme:light dark; background:Canvas; color:CanvasText; font:14px system-ui;
      }
      #drawio header {
        display:flex; align-items:center; gap:12px; padding:10px 16px;
        border-bottom:1px solid color-mix(in srgb, currentColor 16%, transparent);
      }
      #drawio strong {
        font-size:12px; font-weight:600; white-space:nowrap; padding:4px 8px;
        color:light-dark(#174778,#cde6ff); background:light-dark(#e6f1ff,#223954); border-radius:6px;
      }
      #drawio span { overflow-wrap:anywhere }
      #drawio button { margin-left:auto; cursor:pointer; padding:5px 14px; font:inherit; border-radius:6px; border:1px solid GrayText }
      #canvas { flex:1; min-height:0 }
      #canvas iframe { display:block; width:100%; height:100%; border:none }
    </style>
    <div id="drawio">
      ${modal ? `<header>
        ${options.mode === "history" ? "<strong>Read-only</strong>" : ""}
        <span></span><button type="button">Close</button>
      </header>` : ""}
      <div id="canvas">Loading draw.io…</div>
    </div>`;
  // Document editors use srcdoc. Panels and widgets run a separate script.
  return options.mode === "document"
    ? { html: `${html}<script>${script}</script>`, script: "" }
    : { html, script };
}
