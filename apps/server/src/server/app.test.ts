import { expect, test } from "bun:test";
import { createServer, isAssetPath } from "~/server/app";

// #191: repo names can end in anything a file can, so /repos/* deep links must
// reach the SPA shell instead of being mistaken for a missing asset.
test("a repo name ending in .com is a client route, not an asset", () => {
  expect(isAssetPath("/repos/supervivestats/arkheronbuilds.com")).toBe(false);
  expect(isAssetPath("/repos/supervivestats/arkheronbuilds.com/settings")).toBe(false);
  expect(isAssetPath("/repos/supervivestats/arkheronbuilds.com/pr/12")).toBe(false);
});

test("a repo name ending in .js is a client route, not an asset", () => {
  expect(isAssetPath("/repos/vercel/next.js")).toBe(false);
  expect(isAssetPath("/repos/foo/bar.github.io")).toBe(false);
});

test("dotted paths outside /repos/ are still treated as assets", () => {
  expect(isAssetPath("/favicon-nope.png")).toBe(true);
  expect(isAssetPath("/assets/index-deadbeef.js")).toBe(true);
  expect(isAssetPath("/reviews/12")).toBe(false);
});

test("a missing asset still 404s instead of returning the HTML shell", async () => {
  const app = await createServer();
  const res = await app.handle(new Request("http://localhost/favicon-nope.png"));
  expect(res.status).toBe(404);
  expect(res.headers.get("content-type") ?? "").not.toContain("text/html");
});
