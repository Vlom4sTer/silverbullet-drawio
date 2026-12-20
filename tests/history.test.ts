import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { FilterOption } from "@silverbulletmd/silverbullet/type/client";
import { diagramHistory } from "../history.ts";

const path = "Notes/A & B.drawio";
const entry = { rev: "a".repeat(40), timestamp: 1234567890000, author: "Jo", message: "Update" };

function mockHost(t: TestContext, calls: Record<string, (...args: any[]) => unknown>) {
  const host = globalThis as typeof globalThis & {
    syscall(name: string, ...args: unknown[]): Promise<unknown>;
  };
  t.mock.method(host, "syscall", async (name: string, ...args: unknown[]) => {
    if (name === "editor.getCurrentPath") return path;
    if (name === "asset.readAsset") return "data:text/plain;base64,QQ==";
    assert.ok(calls[name], `Unexpected call to ${name}`);
    return calls[name](...args);
  });
}

test("history loads older revisions for the current document and opens a read-only preview", async (t) => {
  const older = { ...entry, rev: "b".repeat(40) };
  const cursors: unknown[] = [];
  let preview = "";
  mockHost(t, {
    "space.listRevisions": (file, before) => {
      assert.equal(file, path);
      cursors.push(before);
      return { uncommitted: true, revisions: [before ? older : entry], more: !before };
    },
    "editor.filterBox": (_label, options: FilterOption[]) => {
      assert.equal(options[0].name, "Uncommitted changes");
      assert.equal(options[1].description, "Update");
      assert.equal(options.length, 3);
      return options.at(-1);
    },
    "space.getRevision": (file, rev) => {
      assert.equal(file, path);
      assert.equal(rev, older.rev);
      return "<mxfile>previous diagram</mxfile>";
    },
    "editor.showPanel": (id, _mode, html, script) => {
      assert.equal(id, "modal");
      preview = html + script;
    },
  });
  await diagramHistory();
  assert.deepEqual(cursors, [undefined, entry.rev]);
  assert.match(preview, /"mode":"history"/);
  assert.match(preview, /bbbbbbbb/);
  assert.match(preview, /previous diagram/);
});

test("cancelling the history picker does not load or write a file", async (t) => {
  mockHost(t, {
    "space.listRevisions": () => ({ revisions: [entry] }),
    "editor.filterBox": () => undefined,
  });
  await diagramHistory();
});

test("a deletion previews the last version before that revision", async (t) => {
  const reads: unknown[] = [];
  let title = "";
  mockHost(t, {
    "space.listRevisions": () => ({ revisions: [entry] }),
    "editor.filterBox": (_label, options) => options[0],
    "space.getRevision": (_file, _rev, parent) => {
      reads.push(parent);
      if (!parent) throw new Error("Could not load revision: 404");
      return "<mxfile/>";
    },
    "editor.showPanel": (_id, _mode, html, script) => { title = html + script; },
  });
  await diagramHistory();
  assert.deepEqual(reads, [undefined, true]);
  assert.match(title, /Before deletion/);
});

test("unavailable history reports the server failure instead of showing an empty list", async (t) => {
  let notification: string[] = [];
  mockHost(t, {
    "space.listRevisions": () => { throw new Error("Revisions are not available for this space"); },
    "editor.flashNotification": (...args) => { notification = args; },
  });
  await diagramHistory();
  assert.match(notification[0], /Revisions are not available/);
  assert.equal(notification[1], "error");
});
