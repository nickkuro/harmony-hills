/**
 * What every test shares: where the build is, where a run writes its
 * throwaway databases and screenshots, a picture to upload, the browser (when
 * Playwright is installed), and an older build for the migration tests.
 */
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { existsSync, mkdirSync, rmSync, symlinkSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { deflateSync } from "node:zlib";

/** The repository. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** The compiled code the tests run against: `npm test` builds it first. */
export const B = process.env.TEST_BUILD ?? join(ROOT, ".testbuild");

/** Where this run's databases and screenshots go. */
export const S = process.env.TEST_OUT ?? join(tmpdir(), "sustainable-horizons-tests");
mkdirSync(S, { recursive: true });

/**
 * The browser, for the checks that need one. Playwright isn't a dependency of
 * the bot, so without it those checks are skipped and the test ends there,
 * passed on what it checked so far.
 */
export async function needBrowser(fails) {
  for (const from of [join(ROOT, "package.json"), import.meta.url]) {
    try {
      return createRequire(from)("playwright");
    } catch {
      // Not found from here; try the next place.
    }
  }
  console.log("skip browser checks: Playwright isn't installed");
  console.log(fails.length ? `${fails.length} failed` : "all passed");
  process.exit(fails.length ? 1 : 0);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A real PNG, a green-and-gold stripe, for anything that takes a picture. */
export function pngFixture(width = 64, height = 40) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolour
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const gold = y < height / 2;
      row.set(gold ? [212, 160, 23] : [22, 51, 47], 1 + x * 3);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * The code as it stood before registrations took any event and positions'
 * words moved to the dashboard, built once and kept, for the tests that open
 * a database made by it. Null where this checkout's history doesn't reach
 * back that far (a shallow clone), and those tests are skipped.
 */
export const OLD_COMMIT = "4ddc9e00f7fcab7de259037c4c6d75f691684446";
export async function oldBuild() {
  const commit = haveOldCommit() ? OLD_COMMIT : null;
  if (!commit) return null;
  const out = join(ROOT, ".testbuild-old", commit.slice(0, 12));
  if (existsSync(join(out, "db", "schema.js"))) return out;
  const src = join(ROOT, ".testbuild-old", `${commit.slice(0, 12)}-src`);
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const archive = execFileSync("git", ["archive", commit, "src", "tsconfig.json", "package.json"], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
  execFileSync("tar", ["-x", "-C", src], { input: archive });
  symlinkSync(join(ROOT, "node_modules"), join(src, "node_modules"));
  console.log(`building the older version (${commit.slice(0, 7)}) for the migration tests, once…`);
  execFileSync(join(ROOT, "node_modules", ".bin", "tsc"), ["--outDir", out], { cwd: src, stdio: "inherit" });
  symlinkSync(join(ROOT, "node_modules"), join(out, "node_modules"));
  copyFileSync(join(ROOT, "package.json"), join(out, "package.json"));
  rmSync(src, { recursive: true, force: true });
  return out;
}

function haveOldCommit() {
  try {
    execFileSync("git", ["cat-file", "-e", `${OLD_COMMIT}^{commit}`], { cwd: ROOT, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
