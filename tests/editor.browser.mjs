import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { createFrame } from "../frame.ts";

test("the distributed plug contains the tested editor and license", () => {
  const bundle = readFileSync("drawio.plug.js", "utf8");
  for (const name of ["drawioframe.js", "editor.html.gz", "drawio-LICENSE.txt"]) {
    const path = "assets/" + name;
    assert.ok(bundle.includes(path) && bundle.includes(readFileSync(path, "base64")), path);
  }
});

const diagram = label => `<mxGraphModel><root>
  <mxCell id="0"/><mxCell id="1" parent="0"/>
  <mxCell id="2" value="${label}" vertex="1" parent="1">
    <mxGeometry x="100" y="100" width="300" height="60" as="geometry"/>
  </mxCell></root></mxGraphModel>`;

// Exercise the actual local editor, sandbox and embed protocol. Only SilverBullet
// is mocked; the editor must bootstrap with the browser completely offline.
async function mount(t, options) {
  t.mock.method(globalThis, "syscall", async (name, plug, asset) => {
    if (name === "system.getConfig") return {};
    assert.deepEqual([name, plug, asset], ["asset.readAsset", "drawio", "assets/drawioframe.js"]);
    return "data:text/javascript;base64," + readFileSync(asset, "base64");
  });
  const { html, script } = await createFrame(options);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/content security policy/i.test(message.text())) errors.push(message.text());
  });
  page.on("request", req => {
    if (/^https?:/.test(req.url())) errors.push(req.url());
  });
  await page.evaluate(({ mode, editor }) => {
    window.calls = [];
    const syscall = async (name, ...args) => {
      if (name === "asset.readAsset" && args[1] === "assets/editor.html.gz") return editor;
      window.calls.push([name, ...args]);
    };
    if (mode === "document") {
      window.silverbullet = Object.assign(new EventTarget(), {
        syscall,
        sendMessage(type, payload) {
          if (type === "file-saved") {
            if (!(payload.data instanceof Uint8Array)) throw Error("Expected document bytes");
            window.calls.push([type, new TextDecoder().decode(payload.data)]);
          } else {
            window.calls.push([type]);
          }
        },
      });
    } else {
      window.syscall = syscall;
    }
  }, {
    mode: options.mode,
    editor: "data:application/gzip;base64," + readFileSync("assets/editor.html.gz", "base64"),
  });
  await page.setContent(html);
  if (script) await page.addScriptTag({ content: script });
  t.after(() => assert.deepEqual(errors, []));
  return page;
}

async function open(page, name, label) {
  await page.evaluate(({ name, xml }) => {
    silverbullet.dispatchEvent(new CustomEvent("file-open", {
      detail: { meta: { name, perm: "rw" }, data: new TextEncoder().encode(xml) },
    }));
  }, { name, xml: diagram(label) });
  const shape = page.frameLocator("#canvas iframe").getByText(label, { exact: true });
  await shape.waitFor();
  return shape;
}

test("switching documents isolates late messages and saves the current UTF-8 bytes", async t => {
  const page = await mount(t, { mode: "document" });
  await open(page, "One.drawio", "First");
  await page.evaluate(() => { window.previous = document.querySelector("iframe").contentWindow; });
  const shape = await open(page, "Folder/Two.drawio", "Second Ω");
  const replies = await page.evaluate(() => {
    dispatchEvent(new MessageEvent("message", {
      source: previous,
      data: JSON.stringify({ event: "autosave", xml: "late first edit" }),
    }));
    silverbullet.dispatchEvent(new Event("request-save"));
    return window.calls.splice(0);
  });
  assert.deepEqual(replies, [["file-saved", diagram("Second Ω")]]);

  await shape.dblclick({ force: true });
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("Edited Ω");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.calls.some(([type]) => type === "file-changed"));
  const saved = await page.evaluate(() => {
    silverbullet.dispatchEvent(new Event("request-save"));
    return window.calls.at(-1);
  });
  assert.equal(saved[0], "file-saved");
  assert.match(saved[1], /Edited Ω/);
  assert.doesNotMatch(saved[1], /First|Second/);
});

test("a revision renders offline and cannot save even from the active frame", async t => {
  const page = await mount(t, {
    mode: "history", path: "One.drawio", xml: diagram("Previous"), title: "Version 1",
  });
  const shape = page.frameLocator("#canvas iframe").getByText("Previous", { exact: true });
  await shape.dblclick({ force: true });
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("Must stay read-only");
  await page.keyboard.press("Escape");
  assert.equal(await shape.isVisible(), true);
  assert.match(await page.locator("header").innerText(), /Read-only[\s\S]*Version 1/);
  await page.evaluate(() => {
    for (const event of ["autosave", "save"]) {
      dispatchEvent(new MessageEvent("message", {
        source: document.querySelector("iframe").contentWindow,
        data: JSON.stringify({ event, xml: "<changed/>" }),
      }));
    }
  });
  await page.getByRole("button", { name: "Close" }).click();
  assert.deepEqual(await page.evaluate(() => window.calls), [["editor.hidePanel", "modal"]]);
});
