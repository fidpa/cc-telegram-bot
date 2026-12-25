import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { homedir, tmpdir } from "os";
import { join } from "path";
import { TEMP_DIR, WORKING_DIR } from "../src/config";
import { checkCommandSafety, checkToolCallSafety } from "../src/security";

const allowed = (tool: string, input: Record<string, unknown>) =>
  checkToolCallSafety(tool, input)[0];

let outside: string;

beforeAll(() => {
  outside = mkdtempSync(join(tmpdir(), "cc-telegram-bot-outside-"));
  writeFileSync(join(outside, "secret.txt"), "secret");
  mkdirSync(join(WORKING_DIR, "sub/deep"), { recursive: true });
  symlinkSync(outside, join(WORKING_DIR, "link"));
  symlinkSync(join(outside, "not-there-yet"), join(WORKING_DIR, "dangling"));
  symlinkSync(join(WORKING_DIR, "sub/deep"), join(WORKING_DIR, "inner"));
  symlinkSync("loop-b", join(WORKING_DIR, "loop-a"));
  symlinkSync("loop-a", join(WORKING_DIR, "loop-b"));
});

afterAll(() => rmSync(outside, { recursive: true, force: true }));

describe("file tools stay inside the allowed paths", () => {
  test("allowed targets", () => {
    for (const path of [
      WORKING_DIR,
      `${WORKING_DIR}/new.txt`,
      `${WORKING_DIR}/sub/not/yet/there.txt`,
      `${WORKING_DIR}/sub/../new.txt`,
      `${WORKING_DIR}/inner/new.txt`,
      `${TEMP_DIR}/doc_1.txt`,
      "relative.txt",
    ]) {
      for (const tool of ["Read", "Write", "Edit"]) {
        expect([tool, path, allowed(tool, { file_path: path })]).toEqual([tool, path, true]);
      }
      expect([path, allowed("NotebookEdit", { notebook_path: path })]).toEqual([path, true]);
    }
  });

  test("targets outside, however they are written", () => {
    for (const path of [
      "/etc/passwd",
      `${TEMP_DIR}/../../etc/passwd`,
      `${WORKING_DIR}/.claude/../../../etc/passwd`,
      "/x/.claude/../../etc/passwd",
      "/srv/other/.claude/notes.md",
      `${WORKING_DIR}-other/file.txt`,
      `${WORKING_DIR}/link/secret.txt`,
      `${WORKING_DIR}/link/new.txt`,
      `${WORKING_DIR}/link/new/dir/new.txt`,
      `${WORKING_DIR}/dangling`,
      `${WORKING_DIR}/link/../secret.txt`,
      `${WORKING_DIR}/loop-a/file.txt`,
      "../outside.txt",
      "~/.ssh/id_ed25519",
    ]) {
      for (const tool of ["Read", "Write", "Edit"]) {
        expect([tool, path, allowed(tool, { file_path: path })]).toEqual([tool, path, false]);
      }
      expect([path, allowed("NotebookEdit", { notebook_path: path })]).toEqual([path, false]);
    }
  });

  test("Claude Code's own plans and saved tool results are readable, not writable", () => {
    for (const dir of ["plans", "projects"]) {
      const file_path = `${homedir()}/.claude/${dir}/a/b.txt`;
      expect(allowed("Read", { file_path })).toBe(true);
      expect(allowed("Write", { file_path })).toBe(false);
    }
    for (const path of [".claude/.credentials.json", ".claude/plans/../.credentials.json"]) {
      expect(allowed("Read", { file_path: `${homedir()}/${path}` })).toBe(false);
    }
  });
});

describe("search tools stay inside the allowed paths", () => {
  test.each([
    ["Glob", { pattern: "**/*.ts" }, true],
    ["Glob", { pattern: `${"WORK"}/**/*.ts` }, true],
    ["Glob", { pattern: "*.ts", path: "sub" }, true],
    ["Glob", { pattern: "sub/../*.ts" }, true],
    ["Glob", { pattern: "/etc/*" }, false],
    ["Glob", { pattern: "/etc/passwd" }, false],
    ["Glob", { pattern: "~/.ssh/*" }, false],
    ["Glob", { pattern: "../../**/*" }, false],
    ["Glob", { pattern: "*/../../../etc/*" }, false],
    ["Glob", { pattern: "link/*" }, false],
    ["Glob", { pattern: "*", path: "/etc" }, false],
    ["Grep", { pattern: "x" }, true],
    ["Grep", { pattern: "/etc/passwd" }, true],
    ["Grep", { pattern: "x", path: "/etc" }, false],
    ["Grep", { pattern: "x", path: "link" }, false],
  ] as Array<[string, Record<string, string>, boolean]>)("%s %j", (tool, input, expected) => {
    const pattern = input.pattern!.replace("WORK", WORKING_DIR);
    expect(allowed(tool, { ...input, pattern })).toBe(expected);
  });
});

describe("rm", () => {
  test.each([
    `sudo rm -r ${"WORK"}/old`,
    `sudo -n rm ${"WORK"}/old`,
    `sudo -u root rm ${"WORK"}/old`,
    `sudo --user root /bin/rm ${"WORK"}/old`,
    `cd /tmp && sudo   rm ${"WORK"}/old`,
    `sudo LANG=C rm ${"WORK"}/old`,
    `sudo true; sudo rm ${"WORK"}/old`,
  ])("%s", (command) => {
    const [safe, reason] = checkCommandSafety(command.replace("WORK", WORKING_DIR));
    expect(safe).toBe(false);
    expect(reason).toContain("sudo rm");
  });

  test("a relative rm target is not taken for one in the working directory", () => {
    expect(checkCommandSafety("cd /etc && rm hosts")[0]).toBe(false);
  });

  test("rm without sudo and sudo without rm stay possible", () => {
    expect(checkCommandSafety(`rm ${WORKING_DIR}/old`)).toEqual([true, ""]);
    expect(checkCommandSafety("sudo systemctl restart nginx")).toEqual([true, ""]);
    expect(checkCommandSafety("sudo -u www-data ls")).toEqual([true, ""]);
  });
});
