/**
 * Startup check for a Claude Code of the operator's own (CLAUDE_CODE_PATH).
 */

import { homedir } from "os";

/**
 * Oldest Claude Code that the SDK documents as able to take the MCP servers over
 * stdin (`mcpServersDelivery` in session.ts): the one bundled with SDK 0.3.331.
 */
const MIN_CLAUDE_CODE_VERSION = "2.1.331";

/**
 * Stop the start if this Claude Code is too old for the MCP servers. It would
 * end every session, and the chat would only show a general error.
 */
export function requireClaudeCodeForMcp(path: string): void {
  const needed =
    `The MCP servers in mcp-config.ts need Claude Code ${MIN_CLAUDE_CODE_VERSION} or newer, ` +
    "which takes them without showing their keys on the command line.";
  const version = readVersion(path);
  if (!version) {
    console.warn(
      `WARNING: Could not read the version of CLAUDE_CODE_PATH (${path}). ${needed}`
    );
  } else if (Bun.semver.order(version, MIN_CLAUDE_CODE_VERSION) < 0) {
    console.error(
      `ERROR: CLAUDE_CODE_PATH (${path}) is Claude Code ${version}. ${needed} ` +
        "Update it, or remove CLAUDE_CODE_PATH to use the one bundled with the Agent SDK."
    );
    process.exit(1);
  }
}

function readVersion(path: string): string | null {
  try {
    const { stdout } = Bun.spawnSync([path, "--version"], {
      // The bot's secrets are still in process.env at this point
      env: { HOME: homedir(), PATH: process.env.PATH },
      timeout: 10_000,
    });
    return stdout.toString().match(/^(\d+\.\d+\.\d+) \(Claude Code\)/m)?.[1] ?? null;
  } catch {
    return null; // not found or not executable, the caller reports it
  }
}
