import { editor, space } from "@silverbulletmd/silverbullet/syscalls";
import type { FilterOption } from "@silverbulletmd/silverbullet/type/client";
import { createFrame } from "./frame.ts";

// SilverBullet's Page History navigator only lists Markdown, but the same
// server-side snapshots also contain the space's .drawio files.
async function pickRevision(path: string): Promise<FilterOption | undefined> {
  const options: FilterOption[] = [];
  let before: string | undefined;
  while (true) {
    const listing = await space.listRevisions(path, before);
    if (listing.mode === "disabled") {
      await editor.flashNotification("Revision history is off for this space.");
      return;
    }
    if (!before && listing.uncommitted) {
      options.push({ name: "Uncommitted changes", orderId: 0 });
    }
    for (const { timestamp, author, message, rev } of listing.revisions) {
      options.push({
        name: [new Date(timestamp).toLocaleString(), author, rev.slice(0, 8)]
          .filter(Boolean).join(" · "),
        description: message,
        orderId: options.length,
        rev,
      });
    }
    if (!options.length) {
      await editor.flashNotification("No revisions yet for this diagram.");
      return;
    }
    const cursor = listing.revisions.at(-1)?.rev;
    const more = listing.more && cursor && cursor !== before;
    const choice = await editor.filterBox(
      "Diagram history",
      more
        ? [...options, { name: "Load more…", more: true, orderId: options.length }]
        : options,
      "Select a version to preview it read-only.",
    );
    if (!choice?.more) return choice;
    before = cursor;
  }
}

async function readVersion(path: string, { name, rev }: FilterOption) {
  if (!rev) {
    const xml = new TextDecoder().decode(await space.readFile(path));
    return { xml, title: name };
  }
  try {
    return { xml: await space.getRevision(path, rev), title: name };
  } catch (error) {
    // Deletion commits have no file. SB's worker bridge only forwards
    // Error.message, so check that as well as the native HTTP status.
    const deleted = error instanceof Error && (
      ("status" in error && error.status === 404) ||
      error.message === "Could not load revision: 404"
    );
    if (!deleted) throw error;
    const xml = await space.getRevision(path, rev, true);
    return { xml, title: `Before deletion · ${name}` };
  }
}

export async function diagramHistory(): Promise<void> {
  const path = await editor.getCurrentPath();
  if (!path.toLowerCase().endsWith(".drawio")) {
    await editor.flashNotification("Open a .drawio file to see its history.");
    return;
  }

  try {
    const choice = await pickRevision(path);
    if (!choice) return;
    const { xml, title } = await readVersion(path, choice);
    const frame = await createFrame({ mode: "history", path, xml, title });
    if ((await editor.getCurrentPath()) === path) {
      await editor.showPanel("modal", 8, frame.html, frame.script);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await editor.flashNotification(`Cannot load diagram history. ${message}`, "error");
  }
}
