import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const versionPattern = /^\d+\.\d+\.\d+$/;

export function selectVersion(current, latest) {
  if (!versionPattern.test(current)) throw new Error("Invalid draw.io lock version");
  if (!latest) return current;
  const tag = latest.tag_name;
  if (latest.draft || latest.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) {
    throw new Error("Expected a stable draw.io release");
  }
  const version = tag.slice(1);
  return version.localeCompare(current, "en", { numeric: true }) > 0 ? version : current;
}

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} failed: ${response.status}`);
  return response;
}

export async function resolveArchive(update) {
  const lock = JSON.parse(readFileSync("drawio.lock.json", "utf8"));
  const latest = update
    ? await (await get("https://api.github.com/repos/jgraph/drawio/releases/latest")).json()
    : undefined;
  const version = selectVersion(lock.version, latest);
  const root = `.cache/drawio-${version}`;
  const archive = root + ".tar.gz";
  mkdirSync(".cache", { recursive: true });
  // An upgrade always fetches a fresh archive from the official repository.
  // For an existing pin, verify the digest even when the archive was cached.
  const upgrading = version !== lock.version;
  if (upgrading || !existsSync(archive)) {
    const response = await get(`https://codeload.github.com/jgraph/drawio/tar.gz/refs/tags/v${version}`);
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  }
  const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
  if (!upgrading && sha256 !== lock.sha256) {
    throw new Error(`Invalid draw.io checksum. Remove ${archive} and retry.`);
  }
  console.log(`Bundling draw.io ${version} (SHA-256 ${sha256})`);
  return { root, archive, version, sha256 };
}
