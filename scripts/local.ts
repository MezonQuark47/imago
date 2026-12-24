/** Runs the whole market on this computer: a chain with a month of trading behind it, and the site on top. */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { connect, deploy, playMonth, startAnvil } from "./chain.ts";
import { startExplorer } from "./explorer.ts";

const [CHAIN, EXPLORER, SITE] = [8611, 8612, 5211];
const DAYS = 30;
const anvil = startAnvil(CHAIN, Math.floor(Date.now() / 1000) - (DAYS + 1) * 86_400);
process.on("exit", () => anvil.kill());
process.on("SIGINT", () => process.exit());

const client = connect(CHAIN);
const node = `http://127.0.0.1:${CHAIN}`;
startExplorer(EXPLORER, node);
const local = await deploy(client, node, `http://127.0.0.1:${EXPLORER}`);
const started = Date.now();
await playMonth(client, local, { days: DAYS });
console.log(`A month of trading, ${await client.getBlockNumber()} blocks, played in ${((Date.now() - started) / 1000).toFixed(1)} s`);
await client.setIntervalMining({ interval: 2 });

const vite = join(import.meta.dirname, "../node_modules/vite/bin/vite.js");
const site = spawn(process.execPath, [vite, "--port", String(SITE), "--strictPort"], {
  stdio: "inherit",
  env: { ...process.env, VITE_LOCAL: JSON.stringify(local) },
});
site.on("exit", () => process.exit());
