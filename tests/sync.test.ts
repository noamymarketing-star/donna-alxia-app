import { test } from "node:test";
import assert from "node:assert/strict";
import {
  story,
  resized,
  fromSrcset,
  topicOf,
  topicIds,
  learnParents,
  feedURL,
  findIds,
  indexURL,
  articleAt,
  syncIndex,
  catalogAsOf,
  indexSize,
  isFresh,
} from "../src/model";

const up = "https://blogs.donnaalxia.com/wp-content/uploads/2026/12/";
const words = "טקסט ".repeat(30);

test("Lists load WordPress's small copies of a cover instead of the 1200px original", () => {
  assert.equal(resized(up + "a.webp", 1200, 800, 300, 300), up + "a-300x200.webp");
  assert.equal(resized(up + "a.webp", 1200, 800, 768), up + "a-768x512.webp");
  assert.equal(resized(up + "tall.jpg", 800, 1200, 300, 300), up + "tall-200x300.jpg");
  // Never enlarged, never resized twice, never guessed without dimensions.
  assert.equal(resized(up + "small.webp", 280, 200, 300, 300), undefined);
  assert.equal(resized(up + "a-300x200.webp", 300, 200, 300, 300), undefined);
  assert.equal(resized(up + "a.webp", undefined, 800, 300, 300), undefined);
  const s = story({
    id: 7,
    title: { rendered: "כתבה" },
    link: "https://blogs.donnaalxia.com/a/",
    categories: [487],
    date: "2026-12-17T11:13:00",
    content: { rendered: "<p>" + words + "</p>" },
    yoast_head_json: { og_image: [{ url: up + "a.webp", width: 1200, height: 800 }] },
  })!;
  assert.equal(s.image, up + "a.webp");
  assert.equal(s.thumb, up + "a-300x200.webp");
  assert.equal(s.wide, up + "a-768x512.webp");
  assert.equal(s.topic, "טיפוח פנים");
});

test("Photos inside an article use a phone-sized copy from srcset", () => {
  const set = `${up}p-300x200.webp 300w, ${up}p-1024x683.webp 1024w, ${up}p-768x512.webp 768w, ${up}p.webp 1200w`;
  assert.equal(fromSrcset(set), up + "p-768x512.webp");
  assert.equal(fromSrcset(`${up}p-300x200.webp 300w`), up + "p-300x200.webp");
  assert.equal(fromSrcset(""), undefined);
  const s = story({
    id: 8,
    title: { rendered: "כתבה" },
    link: "https://blogs.donnaalxia.com/b/",
    categories: [],
    date: "2026-12-17T11:13:00",
    content: {
      rendered: `<p>${words}</p><img src="${up}cover.webp"><p>${words}</p><img src="${up}p.webp" srcset="${set}" alt="תמונה">`,
    },
  })!;
  assert.equal(s.image, up + "cover.webp");
  assert.equal(s.blocks.find((b) => b.kind === "photo")?.src, up + "p-768x512.webp");
  // The cover repeated in the body, in another size, is not shown twice.
  const repeat = story({
    id: 9,
    title: { rendered: "כתבה" },
    link: "https://blogs.donnaalxia.com/c/",
    categories: [],
    date: "2026-12-17T11:13:00",
    content: {
      rendered: `<p>${words}</p><img src="${up}p.webp" srcset="${set}"><p>${words}</p>`,
    },
    yoast_head_json: { og_image: [{ url: up + "p.webp", width: 1200, height: 800 }] },
  })!;
  assert.equal(repeat.blocks.filter((b) => b.kind === "photo").length, 0);
});

test("A category the editors add later is filed under its parent topic, in labels and topic feeds", () => {
  assert.equal(topicOf([99901]), "לייף סטייל");
  learnParents([
    { id: 99901, parent: 487 },
    { id: 99902, parent: 99901 },
    { id: 99903, parent: 0 },
  ]);
  assert.equal(topicOf([99902]), "טיפוח פנים");
  assert.equal(topicOf([99903, 451]), "איפור");
  assert.ok(topicIds("טיפוח פנים").includes(99902));
  assert.ok(!topicIds("לייף סטייל").includes(99903));
  const cats = new URL(feedURL(1, "טיפוח פנים")).searchParams.get("categories")!;
  assert.ok(cats.split(",").includes("99902"));
});

test("New, scheduled and back-dated site articles become searchable; only times are sent", async (t) => {
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const u = new URL(url);
    calls.push(u);
    assert.equal(init.credentials, "omit");
    const page = Number(u.searchParams.get("page"));
    const byDate = u.searchParams.has("after");
    // A scheduled post: published after the last check but last edited before it.
    const scheduled = { id: 990001, slug: "%d7%a9%d7%9e%d7%9f-%D7%95%D7%A8%D7%93%D7%99%D7%9D", title: { rendered: "שמן ורדים לשיער יבש &#8211; מדריך" }, categories: [463], date: "2099-12-19T09:00:00", modified: "2026-12-10T08:00:00" };
    // A back-dated post: edited (published) now, dated weeks ago.
    const backdated = { id: 990002, title: { rendered: "מסכת חימר" }, categories: [458], date: "2026-11-02T09:00:00", modified: "2099-12-18T09:00:00" };
    const rows = byDate ? (page === 1 ? [scheduled] : []) : page === 1 ? [backdated, scheduled] : [];
    return Response.json(rows, { headers: { "X-WP-TotalPages": byDate ? "1" : "2" } });
  });
  const before = indexSize();
  assert.deepEqual(findIds("שמן ורדים", ""), []);
  const result = await syncIndex(catalogAsOf, new AbortController().signal);
  assert.equal(calls.length, 3);
  for (const u of calls) {
    assert.equal(u.origin, "https://blogs.donnaalxia.com");
    assert.equal(u.searchParams.has("search"), false);
  }
  assert.ok(calls.some((u) => u.searchParams.get("after") === catalogAsOf.date));
  assert.ok(calls.some((u) => u.searchParams.get("modified_after") === catalogAsOf.modified));
  assert.equal(result.found.length, 2, "the same post found twice is one entry");
  assert.deepEqual(result.next, { date: "2099-12-19T09:00:00", modified: "2099-12-18T09:00:00" });
  assert.equal(indexSize(), before + 2);
  assert.deepEqual(findIds("שמן ורדים", ""), [990001]);
  assert.deepEqual(findIds("שמן", "שיער").slice(0, 1), [990001]);
  // A link in another article to the one just published opens it in the app.
  assert.equal(articleAt("https://blogs.donnaalxia.com/שמן-ורדים/"), 990001);
  // Newest first: the article published after the catalog leads the existing ones.
  assert.equal(findIds("חימר", "טיפוח פנים")[0], 990002);
  assert.ok(!findIds("חימר", "שיער").includes(990002));
  assert.match(indexURL("modified_after", catalogAsOf.modified, 3), /page=3&modified_after=/);
});

test("A failed sync leaves search working on what the app already knows", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  await assert.rejects(syncIndex(catalogAsOf, new AbortController().signal), /Index unavailable/);
  assert.ok(findIds("גבות", "איפור").length > 0);
});

test("The bundled catalog records the newest post it contains", () => {
  assert.match(catalogAsOf.date, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/);
  assert.match(catalogAsOf.modified, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/);
  assert.ok(indexSize() > 1000);
});

test("'New' badge covers the last three calendar days only", () => {
  const now = new Date(2026, 11, 20, 23, 30);
  assert.equal(isFresh("2026-12-20", now), true);
  assert.equal(isFresh("2026-12-17", now), true);
  assert.equal(isFresh("2026-12-16", now), false);
  assert.equal(isFresh("2026-12-21", now), false);
  assert.equal(isFresh("bad", now), false);
});
