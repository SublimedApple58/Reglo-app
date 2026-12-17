import { cleanClaudeEnv, verifierId } from "@/lib/autoscuole/quiz-theory-verifier";

describe("verificatore del gate (REG-978)", () => {
  it("al processo claude -p non arriva nessuna chiave né endpoint", () => {
    const env = cleanClaudeEnv({
      HOME: "/Users/x",
      PATH: "/usr/bin",
      LANG: "it_IT.UTF-8",
      ANTHROPIC_API_KEY: "sk-ant",
      ANTHROPIC_BASE_URL: "https://proxy",
      OPENAI_API_KEY: "sk-oa",
      GEMINI_API_KEY: "g",
      CLAUDE_CODE_USE_BEDROCK: "1",
      AWS_SECRET_ACCESS_KEY: "a",
      DATABASE_URL: "postgres://x",
      NODE_ENV: "test",
    } as NodeJS.ProcessEnv);
    expect(Object.keys(env).sort()).toEqual(["HOME", "LANG", "PATH", "TERM"]);
  });

  it("verifiedBy dice quale motore ha verificato", () => {
    expect(verifierId({ provider: "claude-code" })).toBe("claude-code:claude-opus-5-5/verifier-v3");
    expect(verifierId({ provider: "openai" })).toMatch(/^openai:/);
  });
});
