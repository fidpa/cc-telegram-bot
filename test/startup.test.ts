/**
 * Behavior that is decided while the process starts, so each case runs in a
 * process of its own, with an empty home directory and no route to Telegram.
 */

import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const SRC = join(import.meta.dir, "../src");
const TOKEN = "1111111111:dummy-value-for-tests";

let home: string;
let botId: string;

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "cc-telegram-bot-startup-"));
  botId = `cc-telegram-bot-startup-${process.pid}`;
});

afterAll(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(`/tmp/${botId}`, { recursive: true, force: true });
});

async function run(args: string[], env: Record<string, string> = {}) {
  const proc = Bun.spawn([process.execPath, ...args], {
    cwd: home, // not the checkout, whose .env Bun would load
    env: {
      PATH: process.env.PATH!,
      HOME: home,
      BOT_ID: botId,
      TELEGRAM_BOT_TOKEN: TOKEN,
      TELEGRAM_ALLOWED_USERS: "42",
      WHISPER_MODE: "off",
      // Nothing listens on this port: every request fails like without network
      HTTPS_PROXY: "http://127.0.0.1:9",
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
    timeout: 15_000,
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, code };
}

/** Evaluates an expression with `config` and `security` in scope. */
async function evaluate(expression: string, env?: Record<string, string>) {
  const script = `
    const config = await import(${JSON.stringify(SRC + "/config.ts")});
    const security = await import(${JSON.stringify(SRC + "/security.ts")});
    console.log("RESULT " + JSON.stringify(${expression}));
    process.exit(0);`;
  const { stdout, stderr } = await run(["-e", script], env);
  const result = stdout.match(/^RESULT (.*)$/m);
  if (!result) throw new Error(`No result:\n${stdout}\n${stderr}`);
  return { value: JSON.parse(result[1]!), stderr };
}

const READ_HOME = `[".ssh/id_ed25519", "Documents/a.txt"].map(
  (f) => security.checkToolCallSafety("Read", { file_path: process.env.HOME + "/" + f })[0]
).concat(security.checkToolCallSafety("Grep", { pattern: "x" })[0])`;

test.concurrent("a start without network does not log the token", async () => {
  const { stdout, stderr, code } = await run([join(SRC, "index.ts")]);

  expect(code).toBe(1);
  expect(stderr).toContain("Telegram");
  expect(stderr).toContain("ECONNREFUSED"); // the reason is still visible
  expect(stdout + stderr).not.toContain(TOKEN);
}, 20_000);

test.concurrent("no console method logs the token", async () => {
  const script = `
    await import(${JSON.stringify(SRC + "/utils.ts")});
    const inner = new Error("request to https://api.telegram.org/bot${TOKEN}/x failed");
    const error = Object.assign(new Error("Network request failed"), { error: inner });
    for (const m of ["log", "info", "debug", "warn", "error"]) console[m]("marker", error, inner.message);
    process.exit(0);`;
  const { stdout, stderr } = await run(["-e", script]);

  expect((stdout + stderr).match(/marker/g)).toHaveLength(5);
  expect(stdout + stderr).not.toContain(TOKEN);
}, 20_000);

test.concurrent("without CLAUDE_WORKING_DIR the home directory is not open", async () => {
  const { value, stderr } = await evaluate(READ_HOME);

  expect(value).toEqual([false, true, false]);
  expect(stderr).toContain("CLAUDE_WORKING_DIR is not set");
}, 20_000);

test.concurrent("a home directory set on purpose stays open", async () => {
  const { value, stderr } = await evaluate(READ_HOME, { CLAUDE_WORKING_DIR: home });

  expect(value).toEqual([true, true, true]);
  expect(stderr).not.toContain("CLAUDE_WORKING_DIR");
}, 20_000);

test.concurrent("an existing open temp folder is closed at startup", async () => {
  const id = `${botId}-open`;
  mkdirSync(`/tmp/${id}`);
  chmodSync(`/tmp/${id}`, 0o755);
  try {
    await evaluate("1", { BOT_ID: id });
    expect(statSync(`/tmp/${id}`).mode & 0o777).toBe(0o700);
  } finally {
    rmSync(`/tmp/${id}`, { recursive: true, force: true });
  }
}, 20_000);

test.concurrent("a temp folder that is a link to elsewhere stops the start", async () => {
  const id = `${botId}-link`;
  await Bun.$`ln -s ${home} /tmp/${id}`.quiet();
  try {
    const { stderr, code } = await run([join(SRC, "config.ts")], { BOT_ID: id });
    expect(code).toBe(1);
    expect(stderr).toContain(`/tmp/${id}`);
  } finally {
    rmSync(`/tmp/${id}`, { force: true });
  }
}, 20_000);
