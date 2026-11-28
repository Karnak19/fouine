import { test, expect } from "bun:test";
import { createServer } from "~/server/app";

test("/sw.js is served uncached so a fixed service worker reaches browsers (#192)", async () => {
  const app = await createServer();
  const res = await app.handle(new Request("http://localhost/sw.js"));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-cache");
  expect(res.headers.get("content-type")).toContain("javascript");
  expect(await res.text()).toContain("fouine-v2");
});
