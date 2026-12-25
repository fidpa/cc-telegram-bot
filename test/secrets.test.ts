import { expect, test } from "bun:test";
import {
  ALERT_SOCKET_SECRET,
  AUDIT_LOG_HMAC_KEY,
  SECRET_ENV_KEYS,
  TELEGRAM_TOKEN,
  stripSecretsFromEnv,
} from "../src/config";
import { redactSecrets } from "../src/utils";

test("every configured secret is redacted", () => {
  const secrets = [TELEGRAM_TOKEN, ALERT_SOCKET_SECRET, AUDIT_LOG_HMAC_KEY];
  for (const secret of secrets) {
    expect(secret.length).toBeGreaterThan(8);
    expect(redactSecrets(`KEY=${secret}`)).toBe("KEY=[REDACTED]");
  }
});

test("Claude's environment keeps no secret except the API key it needs", () => {
  const env: Record<string, string | undefined> = { PATH: "/bin" };
  for (const key of [...SECRET_ENV_KEYS, "TELEGRAM_ALLOWED_USERS", "TELEGRAM_ALLOWED_GROUPS"]) {
    env[key] = "value";
  }

  stripSecretsFromEnv(env);

  expect(Object.keys(env).sort()).toEqual(["ANTHROPIC_API_KEY", "PATH"]);
});
