#!/usr/bin/env node

// Usage: node bin/capture-check.mjs -- <executable> <arg>...
// The command is spawned directly, without a shell. Only the resulting JSON is
// written to stdout. Command output stays private and is reduced to test counts.

import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const MAX_CAPTURE_BYTES = 2 * 1024 * 1024;

function gitSnapshot() {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  const status = spawnSync("git", ["status", "--porcelain=v1", "--untracked-files=normal"], {
    encoding: "utf8",
  });
  if (head.status !== 0 || status.status !== 0) return null;
  return { revision: head.stdout.trim(), clean: status.stdout.trim().length === 0 };
}

function appendBounded(current, chunk) {
  if (current.length >= MAX_CAPTURE_BYTES) return current;
  return current + chunk.toString("utf8", 0, MAX_CAPTURE_BYTES - current.length);
}

function countsFrom(output) {
  const plain = output.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
  // Compound commands and skipped tests must not create a false pass.
  const summaries = plain.match(/^(?:[#ℹ]\s*tests\s+\d+|[ \t]*Tests[ \t]+\d+)/gm) ?? [];
  if (summaries.length > 1 || (plain.match(/^1\.\.\d+/gm) ?? []).length > 1) return null;
  const nodePass = plain.match(/^[#ℹ]\s*pass\s+(\d+)\s*$/m);
  const nodeFail = plain.match(/^[#ℹ]\s*fail\s+(\d+)\s*$/m);
  const nodeTests = plain.match(/^[#ℹ]\s*tests\s+(\d+)\s*$/m);
  if (nodePass && nodeFail && nodeTests) {
    if (Number(nodePass[1]) + Number(nodeFail[1]) !== Number(nodeTests[1])) return null;
    return { passed: Number(nodePass[1]), failed: Number(nodeFail[1]), runner: "Node test" };
  }

  const vitest = plain.match(/^\s*Tests\s+(?:(\d+)\s+failed(?:\s*\|\s*)?)?(?:(\d+)\s+passed)?[^\n]*$/m);
  if (vitest && (vitest[1] || vitest[2])) {
    return { passed: Number(vitest[2] ?? 0), failed: Number(vitest[1] ?? 0), runner: "Vitest" };
  }

  const plan = plain.match(/^1\.\.(\d+)\s*$/m);
  if (plan && !/^ok .*#\s*(?:skip|todo)\b/im.test(plain)) {
    const passed = (plain.match(/^ok\s+\d+\b/gm) ?? []).length;
    const failed = (plain.match(/^not ok\s+\d+\b/gm) ?? []).length;
    if (passed + failed === Number(plan[1])) return { passed, failed, runner: "TAP" };
  }
  return null;
}

function emit(revision, result, reference) {
  process.stdout.write(`${JSON.stringify({
    revision,
    evidence: { check: "Focused checks", result, reference },
  })}\n`);
}

const separator = process.argv.indexOf("--");
const command = separator >= 0 ? process.argv.slice(separator + 1) : [];
const before = gitSnapshot();
if (command.length === 0) {
  emit(before?.revision ?? "unknown", "unknown", "No verification command supplied");
  process.exitCode = 2;
} else {
  let output = "";
  let interrupted = false;
  let startFailed = false;
  const child = spawn(command[0], command.slice(1), { shell: false, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (chunk) => { output = appendBounded(output, chunk); });
  child.stderr.on("data", (chunk) => { output = appendBounded(output, chunk); });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      interrupted = true;
      child.kill(signal);
    });
  }

  child.on("error", () => {
    startFailed = true;
  });

  child.on("close", (code, signal) => {
    const after = gitSnapshot();
    const revision = after?.revision ?? before?.revision ?? "unknown";
    const stable = Boolean(before?.clean && after?.clean && before.revision === after.revision);
    const counts = countsFrom(output);
    const reference = counts
      ? `${counts.runner}: ${counts.passed} passed, ${counts.failed} failed at ${revision.slice(0, 12)}`
      : `${path.basename(command[0])} verification produced no supported summary`;

    if (!stable || startFailed || interrupted || signal || output.length >= MAX_CAPTURE_BYTES || code === null) {
      const unknownReference = !stable
        ? "Working tree or revision changed during verification"
        : startFailed
          ? "Verification command could not start"
          : "Verification was interrupted";
      emit(revision, "unknown", unknownReference);
      process.exitCode = 2;
    } else if (code !== 0 || (counts && counts.failed > 0)) {
      emit(revision, "failed", counts ? reference : `${path.basename(command[0])} verification exited ${code}`);
      process.exitCode = 1;
    } else if (counts && counts.passed > 0 && counts.failed === 0) {
      emit(revision, "passed", reference);
    } else {
      emit(revision, "unknown", reference);
      process.exitCode = 2;
    }
  });
}
