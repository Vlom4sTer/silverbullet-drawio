import { asset, editor, space } from "@silverbulletmd/silverbullet/syscalls";
import type { SlashCompletions } from "@silverbulletmd/silverbullet/type/client";
import { resolveMarkdownLink } from "@silverbulletmd/silverbullet/lib/resolve";
import { base64Decode } from "@silverbulletmd/silverbullet/lib/crypto";
import { createFrame } from "./frame.ts";

export async function openDrawioEditor() {
  const { html } = await createFrame({ mode: "document" });
  return { html };
}

async function editAttachment(path: string) {
  const frame = await createFrame({ mode: "attachment", path });
  await editor.showPanel("modal", 1, frame.html, frame.script);
}

export async function editDrawioDiagram() {
  const page = await editor.getCurrentPage();
  const text = await editor.getText();
  const matches = Array.from(text.matchAll(/\(([^)]+\.(?:svg|png|drawio))\)/gi),
    match => ({ name: match[1] }));
  if (!matches.length) {
    await editor.flashNotification("No PNG, SVG or draw.io diagrams attached to this page.", "error");
    return;
  }
  const selected = matches.length === 1 ? matches[0] : await editor.filterBox("Edit", matches);
  if (selected) await editAttachment(resolveMarkdownLink(page, selected.name));
}

async function createDiagram(type: "widget" | "attachment") {
  const { from, to, text } = await editor.getSelection();
  let name = await editor.prompt("Enter a diagram name:", text);
  if (!name) return false;
  if (type === "widget" && !/\.drawio$/i.test(name)) name += ".drawio";
  if (type === "attachment" && !/\.(svg|png)$/i.test(name)) name += ".svg";

  const path = resolveMarkdownLink(await editor.getCurrentPage(), name);
  if (await space.fileExists(path) && !await editor.confirm("File already exists. Overwrite it?")) {
    return false;
  }
  const ext = path.split(".").pop()!.toLowerCase();
  const sample = await asset.readAsset("drawio", `assets/sample.${ext}.base64`);
  await space.writeFile(path, base64Decode(sample));

  if (type === "widget") {
    await editor.replaceRange(from, to, "```drawio\nurl:" + path + "\n```");
  } else {
    await editor.replaceRange(from, to, `![${name}](${name})`);
    await editAttachment(path);
  }
}

export function createDiagramAsWidget() {
  return createDiagram("widget");
}

export function createDiagramAsAttachment() {
  return createDiagram("attachment");
}

export async function showWidget(widgetContents: string) {
  const path = widgetContents.match(/url:\s*(.+)/i)?.[1].trim();
  if (!path || !(await space.fileExists(path))) {
    return { html: "<pre>File does not exist</pre>", script: "" };
  }
  return createFrame({ mode: "widget", path });
}

export function snippetSlashComplete(): SlashCompletions {
  return {
    options: [{
      label: "drawio",
      detail: "Create new Drawio diagram",
      invoke: "drawio.createDiagramAsWidget",
    }],
  };
}
