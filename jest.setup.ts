import dotenv from "dotenv";
import { TextDecoder, TextEncoder } from "util";

dotenv.config({ path: process.env.DOTENV_CONFIG_PATH ?? ".env.dev" });

// In CI e nei worktree nuovi non c'è `.env.dev`: senza chiave `lib/encrypt.ts`
// lancia «Zero-length key is not supported» e cadono i test che fanno l'hash
// (codici di recupero password, primo accesso). Chiave finta, solo per i test.
if (!process.env.ENCRYPTION_KEY) {
  process.env.ENCRYPTION_KEY = "test-only-encryption-key";
}

if (!process.env.TZ) {
  process.env.TZ = "Europe/Rome";
}

if (typeof global.TextEncoder === "undefined") {
  // Required by Next.js internals in node test runtime.
  (global as typeof globalThis).TextEncoder = TextEncoder as typeof globalThis.TextEncoder;
}

if (typeof global.TextDecoder === "undefined") {
  (global as typeof globalThis).TextDecoder = TextDecoder as typeof globalThis.TextDecoder;
}
