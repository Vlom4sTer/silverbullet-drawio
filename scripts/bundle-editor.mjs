// Build from a verified draw.io release. Keep the source archive for offline rebuilds.
import { execFileSync } from "node:child_process";
import { resolveArchive } from "./drawio-release.mjs";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const { root, archive, version, sha256 } = await resolveArchive(process.argv.includes("--latest"));
execFileSync("tar", ["-xzf", archive, "-C", ".cache"]);
if (readFileSync(`${root}/VERSION`, "utf8").trim() !== version) {
  throw new Error("draw.io source version differs from the release tag");
}
const web = `${root}/src/main/webapp`;
const read = path => readFileSync(`${web}/${path}`, "utf8");
const script = code => `<script>${code.replace(/<\/script/gi, "<\\/script")}</script>`;

function image(path) {
  const mime = path.endsWith(".svg") ? "svg+xml" : path.split(".").pop();
  return `data:image/${mime};base64,${readFileSync(`${web}/${path}`, "base64")}`;
}

// Resolve the diagram's relative clip-art paths at render time, leaving the
// original paths intact in the XML. Include palette previews and toolbar icons.
const images = {};
for (const file of readdirSync(`${web}/img`, { recursive: true }).sort()) {
  if (/\.(svg|png)$/.test(file)) images["img/" + file.replaceAll("\\", "/")] = image("img/" + file);
}
const shapes = readdirSync(`${web}/js`).filter(file => /^shapes(?:-[\d-]+)?\.min\.js$/.test(file));
if (shapes.length !== 1) throw new Error("Expected one draw.io shapes bundle");
const app = read("js/app.min.js")
  .replace('IMAGE_PATH+(Editor.isDarkMode()?"/github-logo-white.svg":"/github-logo.svg")',
    `(Editor.isDarkMode()?"${image("images/github-logo-white.svg")}":"${image("images/github-logo.svg")}")`)
  .replace(/\bIMAGE_PATH\+"\/([\w.-]+\.(?:svg|png|gif))"/g,
    (original, file) => existsSync(`${web}/images/${file}`) ? JSON.stringify(image("images/" + file)) : original);

// Replace the upstream network bootstrap. The parent selects the presentation
// mode via the local URL fragment. Block remote resources even in pasted XML.
const html = `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">
<style>${read("styles/grapheditor.css")}\n${read("mxgraph/css/common.css")}</style>
<style media="(forced-colors: active)">${read("styles/high-contrast.css")}</style>
<body class="geEditor geClassic">
<div id="geInfo"><div id="geStatus">Loading draw.io…</div></div>
<script>
var urlParams = {embed:'1', proto:'json', spin:'1', configure:'1',
  offline:'1', stealth:'1', local:'1', plugins:'0',
  noSaveBtn:'1', noExitBtn:'1', ui:location.hash === '#widget' ? 'min' : 'kennedy'};
var t0 = new Date(), mxIsElectron = false, isLocalStorage = false,
  mxFusionThemeBuild = 'none', mxLanguage = 'en', mxLoadStylesheets = false;
window.addEventListener("keydown", event => {
  if (location.hash === "#document" && (event.ctrlKey || event.metaKey) && ["/", "o"].includes(event.key)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    parent.postMessage(JSON.stringify({event: "shortcut", key: event.key}), "*");
  }
}, true);
</script>
${script(read("js/PreConfig.js"))}
${script(app)}
${script(read("js/" + shapes[0]))}
${script(read("js/stencils.min.js"))}
${script(read("js/extensions.min.js"))}
${script(read("js/PostConfig.js"))}
<script>Editor.initMath();</script>
${script(read("math4/es5/drawio-mathjax.min.js"))}
<script>
const images = new Map(Object.entries(${JSON.stringify(images)}));
const getImage = mxGraph.prototype.getImageFromBundles;
mxGraph.prototype.getImageFromBundles = function(key) {
  return images.get(key) ?? getImage.call(this, key);
};
// App.main fetches one language file and the three bundles already included above.
const getAll = mxUtils.getAll;
mxUtils.getAll = function(urls, loaded) {
  mxUtils.getAll = getAll;
  loaded([{getText: () => ${JSON.stringify(read("resources/dia.txt"))}}]);
};
App.loadScripts = function(scripts, loaded) { loaded(); };
App.main();
</script>`;
writeFileSync("assets/editor.html.gz", gzipSync(html, { level: 9 }));
const license = `draw.io ${version} — https://github.com/jgraph/drawio/tree/v${version}
Copyright JGraph Holdings Ltd and draw.io AG.
Bundled with a custom offline bootstrap, local images, and SilverBullet keyboard shortcuts.

${read("img/LICENSE")}

${readFileSync(`${root}/LICENSE`, "utf8")}`;
writeFileSync("assets/drawio-LICENSE.txt", license);
writeFileSync("drawio.lock.json", JSON.stringify({ version, sha256 }, null, 2) + "\n");
