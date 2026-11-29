import { expect, test } from "bun:test";
import { createServer, isAssetPath, isAuthorized } from "~/server/app";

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

test("GET /public/stats is public and returns only counts", async () => {
  const app = await createServer();
  const res = await app.handle(new Request("http://localhost/public/stats"));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
  expect(res.headers.get("access-control-allow-origin")).toBe("*");
  const body = (await res.json()) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual([
    "findings",
    "findingsBySeverity",
    "prsReviewed",
    "repos",
    "reviews",
    "updatedAt",
  ]);
  for (const k of ["prsReviewed", "repos", "reviews", "findings"]) expect(typeof body[k]).toBe("number");
  const bySeverity = body.findingsBySeverity as Record<string, number>;
  expect(typeof bySeverity).toBe("object");
  expect(Object.values(bySeverity).reduce((n, v) => n + v, 0)).toBe(body.findings as number);
  expect(Number.isNaN(Date.parse(body.updatedAt as string))).toBe(false);
});

test("the session gate never applies to /public/stats", async () => {
  const allowed = await isAuthorized(new Request("http://localhost/public/stats"), {
    enabled: true,
    getSession: async () => null,
  });
  expect(allowed).toBe(true);
});
