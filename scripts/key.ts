/** The key that deploys the contracts. It is made here on first use and kept in .keys, which git does not see. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Hex } from "viem";
import { generatePrivateKey, mnemonicToAccount, privateKeyToAccount } from "viem/accounts";

const file = join(import.meta.dirname, "../.keys/deployer");

export function deployer(rehearsal = false) {
  // Every local chain gives coins to the accounts of this sentence.
  if (rehearsal) return mnemonicToAccount("test test test test test test test test test test test junk");
  if (!existsSync(file)) {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, generatePrivateKey(), { mode: 0o600, flag: "wx" });
  }
  return privateKeyToAccount(readFileSync(file, "utf8").trim() as Hex);
}

if (import.meta.main) console.log(deployer().address);
