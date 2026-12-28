#!/usr/bin/env node
/**
 * Runs the tests: builds the code into .testbuild, then runs every
 * test/*.test.mjs on its own, one after another, each against its own
 * throwaway database and a real copy of the dashboard and website.
 *
 *   npm test                  everything
 *   npm test -- orders        only tests whose names contain "orders"
 *   npm test -- --no-build    skip the build (it's already fresh)
 *   npm test -- --verbose     show every check, not just failures
 *   TEST_SHOTS=./shots npm test   keep the screenshots the browser checks take
 *
 * Browser checks need Playwright, which isn't a dependency of the bot; without
 * it they're skipped and the rest still runs.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const verbose = args.includes("--verbose");
const filters = args.filter((arg) => !arg.startsWith("--"));
const BUILD = join(ROOT, ".testbuild");

if (!args.includes("--no-build")) {
  process.stdout.write("Building… ");
  rmSync(BUILD, { recursive: true, force: true });
  const built = spawnSync(join(ROOT, "node_modules", ".bin", "tsc"), ["--outDir", BUILD], { cwd: ROOT, encoding: "utf8" });
  if (built.status !== 0) {
    console.log("failed.\n");
    console.log(built.stdout + built.stderr);
    process.exit(1);
  }
  console.log("done.");
}

const keep = Boolean(process.env.TEST_SHOTS);
const out = keep ? resolve(process.env.TEST_SHOTS) : mkdtempSync(join(tmpdir(), "sh-tests-"));
mkdirSync(out, { recursive: true });

const tests = readdirSync(join(ROOT, "test"))
  .filter((name) => name.endsWith(".test.mjs"))
  .filter((name) => filters.length === 0 || filters.some((filter) => name.includes(filter)))
  .sort();

let failed = 0;
const started = Date.now();
for (const name of tests) {
  const t0 = Date.now();
  const run = spawnSync(process.execPath, [join(ROOT, "test", name)], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 5 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, TEST_OUT: out, TEST_BUILD: BUILD },
  });
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const lines = output.split("\n");
  const checks = lines.filter((line) => line.startsWith("ok  ")).length;
  const fails = lines.filter((line) => line.startsWith("FAIL"));
  const skipped = lines.filter((line) => line.startsWith("skip"));
  const ok = run.status === 0 && fails.length === 0;
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const label = name.replace(/\.test\.mjs$/, "");
  console.log(`${ok ? "✔" : "✘"} ${label}  ${checks} checks, ${secs}s${skipped.length ? `  (${skipped.join("; ")})` : ""}`);
  if (verbose) for (const line of lines.filter((line) => line.startsWith("ok  ") || line.startsWith("FAIL"))) console.log(`    ${line}`);
  if (!ok) {
    failed += 1;
    for (const line of fails) console.log(`    ${line}`);
    if (fails.length === 0) {
      // It died rather than failing a check: show how.
      console.log(lines.filter((line) => !line.startsWith("[db]") && !line.startsWith("[web]")).slice(-25).map((line) => `    ${line}`).join("\n"));
      if (run.error) console.log(`    ${run.error.message}`);
    }
  }
}

if (!keep) rmSync(out, { recursive: true, force: true });
const total = ((Date.now() - started) / 1000).toFixed(0);
console.log(failed ? `\n${failed} of ${tests.length} failed (${total}s).` : `\nAll ${tests.length} passed (${total}s).${keep ? ` Screenshots in ${out}.` : ""}`);
process.exit(failed ? 1 : 0);
