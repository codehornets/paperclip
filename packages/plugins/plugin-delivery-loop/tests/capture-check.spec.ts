import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";

const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../bin/capture-check.mjs");

function repository() {
  const directory = mkdtempSync(path.join(tmpdir(), "paperclip-capture-check-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: directory });
  mkdirSync(path.join(directory, ".git", "test-hooks"));
  execFileSync("git", ["config", "core.hooksPath", ".git/test-hooks"], { cwd: directory });
  execFileSync("git", ["config", "user.name", "Capture Test"], { cwd: directory });
  execFileSync("git", ["config", "user.email", "capture@example.test"], { cwd: directory });
  writeFileSync(path.join(directory, "tracked.txt"), "initial\n");
  execFileSync("git", ["add", "tracked.txt"], { cwd: directory });
  execFileSync("git", ["commit", "-qm", "initial"], { cwd: directory });
  return directory;
}

function run(directory: string, script: string) {
  const result = spawnSync(process.execPath, [cli, "--", process.execPath, "-e", script], {
    cwd: directory,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, value: JSON.parse(result.stdout) };
}

describe("capture-check", () => {
  it("captures revision-bound Node test and ANSI Vitest passes", () => {
    const directory = repository();
    const node = run(directory, "console.log('secret-token\\n# tests 3\\n# pass 3\\n# fail 0')");
    const vitest = run(directory, "console.log('\\u001b[32m Tests  4 passed (4)\\u001b[0m')");

    expect(node.status).toBe(0);
    expect(node.value.evidence).toMatchObject({ check: "Focused checks", result: "passed" });
    expect(node.value.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(node.stdout.trim().split("\n")).toHaveLength(1);
    expect(node.stdout).not.toContain("secret-token");
    expect(vitest.status).toBe(0);
    expect(vitest.value.evidence.result).toBe("passed");
  });

  it("supports complete TAP output", () => {
    const result = run(repository(), "console.log('TAP version 13\\nok 1 - one\\nok 2 - two\\n1..2')");
    expect(result.status).toBe(0);
    expect(result.value.evidence.reference).toContain("TAP: 2 passed, 0 failed");
  });

  it("never treats failures or unsupported summaries as passing", () => {
    const directory = repository();
    const failedSummary = run(directory, "console.log('Tests  2 failed | 1 passed (3)')");
    const nonzero = run(directory, "process.exitCode=7");
    const unknown = run(directory, "console.log('looks good')");

    expect(failedSummary).toMatchObject({ status: 1, value: { evidence: { result: "failed" } } });
    expect(nonzero).toMatchObject({ status: 1, value: { evidence: { result: "failed" } } });
    expect(unknown).toMatchObject({ status: 2, value: { evidence: { result: "unknown" } } });
  });

  it("does not promote skipped TAP plans or mixed runner summaries", () => {
    const directory = repository();
    for (const text of ["ok 1 - skipped # SKIP\\n1..1", "Tests 2 passed (2)\\nTests 1 failed (1)"]) {
      expect(run(directory, "console.log('" + text + "')").value.evidence.result).toBe("unknown");
    }
  });

  it("returns unknown for an interrupted command", () => {
    const result = run(repository(), "process.kill(process.pid, 'SIGTERM')");
    expect(result).toMatchObject({ status: 2, value: { evidence: { result: "unknown" } } });
  });

  it("returns unknown when the working tree is dirty before or after the check", () => {
    const dirtyBefore = repository();
    writeFileSync(path.join(dirtyBefore, "untracked.txt"), "dirty\n");
    const before = run(dirtyBefore, "console.log('# tests 1\\n# pass 1\\n# fail 0')");
    const dirtyAfter = repository();
    const after = run(dirtyAfter, "require('node:fs').writeFileSync('changed.txt','dirty'); console.log('# tests 1\\n# pass 1\\n# fail 0')");

    expect(before.value.evidence.result).toBe("unknown");
    expect(after.value.evidence.result).toBe("unknown");
  });

  it("returns unknown when the revision changes during the check", () => {
    const script = [
      "const { writeFileSync } = require('node:fs')",
      "const { execFileSync } = require('node:child_process')",
      "writeFileSync('tracked.txt', 'changed\\n')",
      "execFileSync('git', ['add', 'tracked.txt'])",
      "execFileSync('git', ['commit', '-qm', 'changed'])",
      "console.log('# tests 1\\n# pass 1\\n# fail 0')",
    ].join(";");
    const result = run(repository(), script);

    expect(result).toMatchObject({ status: 2, value: { evidence: { result: "unknown" } } });
    expect(result.value.evidence.reference).toContain("revision changed");
  });
});
