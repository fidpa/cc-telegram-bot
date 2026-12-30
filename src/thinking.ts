/**
 * How much Claude thinks about a message, and the SDK options for it.
 */

import type { Options } from "@anthropic-ai/claude-agent-sdk";
import {
  THINKING_DEEP_KEYWORDS,
  THINKING_DEFAULT,
  THINKING_KEYWORDS,
} from "./config";

type ThinkingLevel = "off" | "normal" | "deep";

/**
 * Determine thinking level from the message keywords, floored at
 * THINKING_DEFAULT.
 *
 * Keywords raise, never lower: a baseline of `deep` is not undone by a message
 * that happens to contain a `normal` keyword. Anything else would make the
 * floor conditional on wording, which is the opposite of a floor.
 */
export function getThinkingLevel(message: string): ThinkingLevel {
  const msgLower = message.toLowerCase();
  const rank: Record<ThinkingLevel, number> = { off: 0, normal: 1, deep: 2 };

  let level: ThinkingLevel = THINKING_DEFAULT;

  // Check deep thinking triggers first (more specific)
  if (THINKING_DEEP_KEYWORDS.some((k) => msgLower.includes(k))) {
    level = "deep";
  } else if (THINKING_KEYWORDS.some((k) => msgLower.includes(k))) {
    level = "normal";
  }

  return rank[level] >= rank[THINKING_DEFAULT] ? level : THINKING_DEFAULT;
}

/**
 * Map a thinking level to SDK options.
 *
 * The deprecated `maxThinkingTokens` is only honoured as on/off on current
 * models, which collapsed "deep" into "normal". `effort` restores the
 * distinction between the two enabled levels.
 */
export function getThinkingOptions(
  level: ThinkingLevel
): Pick<Options, "thinking" | "effort"> {
  switch (level) {
    case "deep":
      return { thinking: { type: "adaptive" }, effort: "max" };
    case "normal":
      return { thinking: { type: "adaptive" }, effort: "high" };
    case "off":
      return { thinking: { type: "disabled" } };
  }
}
