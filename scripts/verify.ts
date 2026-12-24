/** Shows the explorer the source of every contract, so that anybody can read it there. */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { encodeAbiParameters } from "viem";
import { factoryAbi, marketAbi } from "../src/chain/abi.ts";
import { chain, client, deployment } from "../src/chain/config.ts";

const API = `${chain.blockExplorers.default.url}/api`;
const contracts = join(import.meta.dirname, "../contracts");
const one = [{ type: "address" }] as const;
const owner = await client.readContract({ address: deployment.market, abi: marketAbi, functionName: "owner" });
const implementation = await client.readContract({ address: deployment.factory, abi: factoryAbi, functionName: "implementation" });

const jobs = [
  { name: "Market", address: deployment.market, args: encodeAbiParameters([...one, ...one], [owner, owner]) },
  { name: "CollectionFactory", address: deployment.factory, args: encodeAbiParameters(one, [deployment.market]) },
  { name: "Collection", address: implementation, args: encodeAbiParameters(one, [deployment.market]) },
];

const ask = async (fields: Record<string, string>) => {
  const answer = await fetch(API, { method: "POST", body: new URLSearchParams({ module: "contract", ...fields }) });
  return (await answer.json()) as { status: string; result: string };
};
const { version } = JSON.parse(readFileSync(join(contracts, "out/Market.sol/Market.json"), "utf8")).metadata.compiler as { version: string };

function run(args: string[]): string {
  const { stdout, stderr, status } = spawnSync(process.execPath, ["forge.mjs", ...args], { cwd: contracts, encoding: "utf8", maxBuffer: 1 << 28 });
  if (status !== 0) throw new Error(stderr);
  return stdout;
}

for (const { name, address, args } of jobs) {
  const source = run(["verify-contract", address, `src/${name}.sol:${name}`, "--show-standard-json-input"]);
  const sent = await ask({
    action: "verifysourcecode", contractaddress: address, sourceCode: source, codeformat: "solidity-standard-json-input",
    contractname: `src/${name}.sol:${name}`, compilerversion: `v${version}`, constructorArguements: args.slice(2),
  });
  let said = sent.result;
  for (let i = 0; sent.status === "1" && i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    said = (await ask({ action: "checkverifystatus", guid: sent.result })).result;
    if (!/pending|queue/i.test(said)) break;
  }
  console.log(`${name} ${address}: ${said}`);
}
