import { expect, it } from "vitest";
import { fill } from "../scripts/page.ts";

it("lets nobody write into the head of a page through the name of a piece", () => {
  const page = `<title>Imago</title><meta name="description" content="A market" /><meta property="og:title" content="Imago" /><p>rest</p>`;
  const made = fill(page, "c/x/1", `$1"><script>alert(1)</script>$&`, `"/><b>`, "og.jpg");
  expect(made).toBe(`<title>$1&quot;>&lt;script>alert(1)&lt;/script>$&amp;</title><meta name="description" content="&quot;/>&lt;b>" /><meta property="og:title" content="$1&quot;>&lt;script>alert(1)&lt;/script>$&amp;" /><p>rest</p>`);
});
