function mountDrawio({ mode, path, xml, title, editorUrl }) {
  const host = globalThis.silverbullet;
  const call = host?.syscall ?? globalThis.syscall;
  const canvas = document.getElementById("canvas");
  const close = document.querySelector("#drawio button");
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let frame, bytes, readOnly, loaded;
  let writing = Promise.resolve();
  let exportPending = false;
  let saveFailed = false;

  function pngDataUrl(data) {
    let binary = "";
    for (let i = 0; i < data.length; i += 8192) {
      binary += String.fromCharCode(...data.subarray(i, i + 8192));
    }
    return "data:image/png;base64," + btoa(binary);
  }

  function decodeBase64(dataUrl) {
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
    const binary = atob(base64);
    const result = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i);
    return result;
  }

  // SilverBullet can re-render a widget in the same outer window.
  globalThis.drawioListeners?.abort();
  const controller = globalThis.drawioListeners = new AbortController();
  const { signal } = controller;

  function error(reason) {
    if (!signal.aborted) {
      const message = String(reason);
      if (!loaded) canvas.textContent = message;
      call("editor.flashNotification", message, "error");
    }
  }

  async function bundledEditor() {
    const url = await call("asset.readAsset", "drawio", "assets/editor.html.gz");
    const compressed = new Blob([decodeBase64(url)]);
    const stream = compressed.stream().pipeThrough(new DecompressionStream("gzip"));
    // Keep one local URL per host, avoiding a copy of the entire application
    // in the DOM every time the user switches documents.
    const blob = await new Response(stream, { headers: { "Content-Type": "text/html" } }).blob();
    if (signal.aborted) return;
    const src = URL.createObjectURL(blob);
    signal.addEventListener("abort", () => URL.revokeObjectURL(src), { once: true });
    return src + "#" + mode;
  }

  let template;
  async function open({ meta, data }) {
    // Each navigation gets a fresh window. A late init/export/autosave from
    // the previous diagram cannot be applied to the newly selected path.
    path = meta.name;
    bytes = data;
    readOnly = mode === "history" || meta.perm === "ro";
    loaded = false;
    const next = document.createElement("iframe");
    frame = next;
    next.title = path;
    next.sandbox = "allow-scripts allow-modals allow-downloads";
    canvas.textContent = "Loading draw.io…";
    if (editorUrl) {
      const url = new URL(editorUrl, document.baseURI);
      if (!["https:", "http:"].includes(url.protocol)) throw Error("Invalid draw.io editor URL");
      const params = { embed: 1, proto: "json", configure: 1, noSaveBtn: 1, noExitBtn: 1 };
      if (mode === "widget") params.ui = "min";
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      next.src = url.href;
    } else {
      template ??= bundledEditor();
      next.src = await template;
    }
    if (next === frame && !signal.aborted) canvas.replaceChildren(next);
  }

  function send(action, fields = {}) {
    // The sandbox has an opaque origin. Only address the active child window.
    frame.contentWindow.postMessage(JSON.stringify({ action, ...fields }), "*");
  }

  function write(data) {
    const name = path;
    writing = writing.then(() => call("space.writeFile", name, data))
      .then(() => {
        saveFailed = false;
        send("status", { messageKey: "allChangesSaved", modified: false });
      })
      .catch(e => {
        saveFailed = true;
        error(e);
      });
  }

  function receive(msg) {
    const ext = path.split(".").pop().toLowerCase();
    switch (msg.event) {
      case "shortcut":
        if (mode === "document" && !editorUrl) {
          if (msg.key === "/") call("editor.invokeCommand", "Open Command Palette");
          if (msg.key === "o") call("editor.invokeCommand", "Navigate: Tree");
        }
        break;
      case "configure":
        send("configure", { config: {} });
        break;
      case "init": {
        const content = ext === "png"
          ? { xmlpng: pngDataUrl(bytes) }
          : { xml: decoder.decode(bytes) };
        send("load", { ...content, readOnly, autosave: readOnly ? 0 : 1, title: path });
        break;
      }
      case "load":
        loaded = true;
        break;
      case "save":
      case "autosave":
        if (readOnly || !loaded || typeof msg.xml !== "string") return;
        bytes = encoder.encode(msg.xml);
        if (mode === "document") {
          host.sendMessage("file-changed");
        } else if (ext === "drawio") {
          write(bytes);
        } else {
          exportPending = true;
          send("export", { format: "xml" + ext, xml: msg.xml });
        }
        break;
      case "export":
        // draw.io reports "svg" for xmlsvg, and "xmlpng" for xmlpng.
        if (!exportPending || readOnly || !loaded) return;
        exportPending = false;
        if (msg.format !== ext && msg.format !== "xml" + ext) throw Error("Unexpected export format");
        write(decodeBase64(msg.data));
        break;
    }
  }

  window.addEventListener("message", event => {
    if (event.source === window.parent) return;
    // Keep nested frame messages out of SilverBullet's outer message bridge.
    event.stopImmediatePropagation();
    if (!frame?.contentWindow || event.source !== frame.contentWindow ||
        typeof event.data !== "string") return;
    try {
      receive(JSON.parse(event.data));
    } catch (e) {
      error(e);
    }
  }, { capture: true, signal });

  if (close) {
    document.querySelector("#drawio span").textContent = mode === "history"
      ? path + " · " + title : path;
    close.onclick = async () => {
      if (exportPending) {
        await call("editor.flashNotification", "Waiting for image export…");
        return;
      }
      await writing;
      if (saveFailed && !await call("editor.confirm", "Save failed. Close without saving?")) return;
      await call("editor.hidePanel", "modal");
    };
  }

  if (mode === "document") {
    for (const name of ["file-open", "file-update"]) {
      host.addEventListener(name, event => open(event.detail).catch(error), { signal });
    }
    host.addEventListener("focus", () => frame?.focus(), { signal });
    host.addEventListener("request-save", () => {
      // SilverBullet attributes this reply to the current document.
      host.sendMessage("file-saved", { data: bytes });
    }, { signal });
  } else if (mode === "history") {
    open({ meta: { name: path }, data: encoder.encode(xml) }).catch(error);
  } else {
    call("space.readFileWithMeta", path).then(open).catch(error);
  }
}
