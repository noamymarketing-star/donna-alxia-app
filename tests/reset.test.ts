import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogAsOf } from "../src/model";

// The phone's storage, standing in for the real one, which needs a phone.
const disk = new Map<string, string>();
const storage = {
  multiGet: async (keys: string[]) => keys.map((k) => [k, disk.get(k) ?? null]),
  multiRemove: async (keys: string[]) => keys.forEach((k) => disk.delete(k)),
  setItem: async (k: string, v: string) => void disk.set(k, v),
};
const path = require.resolve("@react-native-async-storage/async-storage");
require.cache[path] = {
  id: path,
  filename: path,
  loaded: true,
  exports: { __esModule: true, default: storage },
} as unknown as NodeJS.Module;
const { restore, forget, refreshIndex, cachedHome, rememberHome } =
  require("../src/store") as typeof import("../src/store");

const later = "2099-01-01T00:00:00";
const story = { id: 990100, title: "כתבה מהאתר", blocks: [] } as never;

test("Reset removes what was kept from the site and starts again from the bundled catalog", async (t) => {
  disk.set("donna.index.v1", JSON.stringify({ since: { date: later, modified: later }, entries: [], parents: [], checked: Date.now() }));
  disk.set("donna.home.v1", JSON.stringify({ items: [story], at: Date.now() }));
  await restore();
  assert.equal(cachedHome()?.length, 1);
  await forget();
  assert.deepEqual([...disk.keys()], []);
  assert.equal(cachedHome(), undefined);
  const asked: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(new URL(url));
    return new Response("[]");
  });
  // Not held back by the earlier check, and asking from the bundled catalog's time.
  await refreshIndex(new AbortController().signal);
  assert.equal(asked.find((u) => u.searchParams.has("after"))?.searchParams.get("after"), catalogAsOf.date);
});

test("A check of the site still running at reset time does not write its answer back", async (t) => {
  await forget();
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  t.mock.method(globalThis, "fetch", async () => {
    await held;
    return new Response("[]");
  });
  const check = refreshIndex(new AbortController().signal, true);
  await forget();
  answer();
  assert.equal(await check, 0);
  assert.equal(disk.has("donna.index.v1"), false);
});

test("What is read after a reset is kept as usual", () => {
  rememberHome([story]);
  assert.equal(cachedHome()?.length, 1);
  assert.equal(disk.has("donna.home.v1"), true);
});
