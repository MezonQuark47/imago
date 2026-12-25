/**
 * Paints the house collections into public/art. Start the site first: npm run dev. Then: node art/render.mjs [set] [from] [to]
 * The set "swarm" is the one sheet from which all of them fly at once.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const [only, from = "1", to = "99"] = process.argv.slice(2);
const site = process.env.SITE ?? "http://localhost:5173";
const browser = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const port = 9500 + Math.floor(Math.random() * 90);
const SIZES = [["l", 1200, 0.9], ["m", 640, 0.88], ["s", 240, 0.84]];

const chrome = spawn(browser, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "imago-studio-"))}`,
  "--no-first-run", "--disable-extensions", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--force-color-profile=srgb", `${site}/art/studio.html`,
], { stdio: "ignore" });

let page;
for (let i = 0; i < 100 && !page; i++) {
  await new Promise((done) => setTimeout(done, 100));
  page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((all) => all.find((t) => t.url.includes("studio.html")), () => undefined);
}
if (!page) throw new Error("The browser did not start.");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done) => (socket.onopen = done));
let count = 0;
const run = (expression) => new Promise((done, fail) => {
  const id = ++count;
  const hear = ({ data }) => {
    const answer = JSON.parse(data);
    if (answer.id !== id) return;
    socket.removeEventListener("message", hear);
    if (answer.error) return fail(new Error(answer.error.message));
    const { exceptionDetails, result } = answer.result;
    exceptionDetails ? fail(new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)) : done(result.value);
  };
  socket.addEventListener("message", hear);
  socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
});

try {
  let counts;
  for (let i = 0; i < 200 && !counts; i++) {
    await new Promise((done) => setTimeout(done, 100));
    counts = await run("window.counts").catch(() => undefined);
  }
  if (!only || only === "swarm") {
    const data = Buffer.from(await run("sheet(0.86)"), "base64");
    writeFileSync(join(root, "public/art/kaleidoscope/swarm.webp"), data);
    console.log("swarm", `${Math.round(data.length / 1024)} KB`);
  }
  for (const [set, all] of Object.entries(counts)) {
    if (only && only !== set) continue;
    const before = set === "many-of-a-kind" ? "edition-" : "";
    mkdirSync(join(root, "public/art", set), { recursive: true });
    for (let id = Number(from); id <= Math.min(all, Number(to)); id++) {
      for (const [name, size, quality] of SIZES) {
        const data = Buffer.from(await run(`take("${set}", ${id}, ${size}, ${quality})`), "base64");
        writeFileSync(join(root, "public/art", set, `${before}${id}-${name}.webp`), data);
        if (name === "l") console.log(set, id, `${Math.round(data.length / 1024)} KB`);
      }
      if (before) writeFileSync(join(root, "public/art", set, `${before}${id}-cut.webp`), Buffer.from(await run(`cutout("${set}", ${id}, 0.86)`), "base64"));
    }
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  chrome.kill();
  socket.close();
}
