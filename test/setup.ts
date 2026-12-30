/**
 * Preload for `bun test` (see bunfig.toml).
 *
 * Keeps a test run away from a bot that is installed on the same machine. Bun
 * loads `.env` before this file runs, so in a configured checkout process.env
 * already holds the live token, socket path and database path. Without the
 * reset below, startAlertSocket() would delete the socket of the running bot.
 */

import { afterAll, mock } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "fs";
import * as os from "os";
import { join } from "path";
import { fakeQuery } from "./helpers/claude";

const home = mkdtempSync(join(os.tmpdir(), "cc-telegram-bot-test-"));
const botId = `cc-telegram-bot-test-${process.pid}`;

// .env.example names every setting (the config-docs CI job enforces that), so
// it is the list of variables to drop.
const envExample = readFileSync(join(import.meta.dir, "../.env.example"), "utf-8");
for (const [, name] of envExample.matchAll(/^#? ?([A-Z_]{4,})=/gm)) {
  delete process.env[name!];
}

// Only this folder is open to Claude, the rest of the home directory is not.
const workingDir = join(home, "work");
mkdirSync(workingDir);

Object.assign(process.env, {
  HOME: home,
  BOT_ID: botId,
  TELEGRAM_BOT_TOKEN: "test-token-not-real",
  TELEGRAM_ALLOWED_USERS: "42",
  TELEGRAM_ALLOWED_GROUPS: "-1001",
  CLAUDE_WORKING_DIR: workingDir,
  ALLOWED_PATHS: workingDir,
  ALERT_SOCKET_PATH: join(home, "alerts.sock"),
  ALERT_SOCKET_SECRET: "test-socket-secret",
  AUDIT_LOG_HMAC_KEY: "test-hmac-key",
  WHISPER_MODE: "off",
  // All tests write as the same user, together more than 20 messages a minute.
  RATE_LIMIT_ENABLED: "false",
});

// config.ts asks homedir(), which ignores later changes to process.env.HOME.
mock.module("os", () => ({ ...os, homedir: () => home }));

// No test may start the real Claude CLI.
mock.module("@anthropic-ai/claude-agent-sdk", () => ({ query: fakeQuery }));

// Registered in a preload, so it runs once, after the last test file.
afterAll(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(`/tmp/${botId}`, { recursive: true, force: true });
});
