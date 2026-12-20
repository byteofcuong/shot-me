import { describe, expect, it } from "vitest";
import { parseCorsOrigins } from "../src/cors.js";

const allows = (list: Array<string | RegExp>, origin: string) =>
  list.some((o) => (typeof o === "string" ? o === origin : o.test(origin)));

describe("parseCorsOrigins", () => {
  it("returns an empty list for missing input", () => {
    expect(parseCorsOrigins(undefined)).toEqual([]);
    expect(parseCorsOrigins(" , ")).toEqual([]);
  });

  it("treats a lone * as allow-any", () => {
    expect(parseCorsOrigins("*")).toEqual([]);
    expect(parseCorsOrigins("https://a.vercel.app, *")).toEqual([]);
  });

  it("keeps exact origins and strips a trailing slash", () => {
    expect(parseCorsOrigins("https://shot-me.vercel.app/, http://localhost:5173")).toEqual([
      "https://shot-me.vercel.app",
      "http://localhost:5173",
    ]);
  });

  it("turns * into a pattern limited to one host label", () => {
    const list = parseCorsOrigins("https://shot-me-*.vercel.app");
    expect(allows(list, "https://shot-me-git-main-abc123.vercel.app")).toBe(true);
    expect(allows(list, "https://shot-me-x.vercel.app.evil.com")).toBe(false);
    expect(allows(list, "https://evil.com/shot-me-x.vercel.app")).toBe(false);
    expect(allows(list, "https://shot-me-a.b.vercel.app")).toBe(false);
  });
});
