import { test } from "node:test";
import assert from "node:assert/strict";
import { adSpot,
  Story,
  story,
  fetchFeed,
  feedURL,
  findIds,
  initial,
  localDay,
  mark,
  unique,
  withSteps,
  filterStories,
  toggleSaved,
} from "../src/model";
import issue from "../src/issue.json";

const all = issue as Story[];
test("Offline issue contains readable Hebrew articles with first-party source links", () => {
  assert.equal(all.length, 36);
  assert.equal(new Set(all.map((x) => x.id)).size, 36);
  for (const item of all) {
    assert.ok(item.blocks.length > 8);
    assert.match(item.title, /[א-ת]/);
    assert.match(item.url, /^https:\/\/blogs\.donnaalxia\.com\//);
    assert.ok(!item.blocks.some((b) => b.text.includes("<script")));
  }
});
test("Search handles punctuation, topic restriction and duplicate feeds", () => {
  assert.ok(filterStories(all, "ציפורניים", "לק ג׳ל").length > 0);
  assert.equal(filterStories(all, "שיער", "לק ג׳ל").length, 0);
  assert.equal(unique(all, all).length, all.length);
  const url = new URL(feedURL(2, "איפור"));
  assert.ok(url.searchParams.get("categories")?.includes("451"));
});
test("Search stays on the device, only public IDs go into article requests", () => {
  const matches = findIds("גבות", "איפור");
  assert.ok(matches.includes(42751));
  const url = new URL(feedURL(1, "איפור", matches.slice(0, 12)));
  assert.equal(url.searchParams.has("search"), false);
  assert.equal(url.href.includes(encodeURIComponent("גבות")), false);
  assert.match(url.searchParams.get("include")!, /^[0-9,]+$/);
});
test("Offline saved stories keep all text and are removable", () => {
  const lib = toggleSaved(initial(), all[1]);
  const roundtrip = JSON.parse(JSON.stringify(lib));
  assert.deepEqual(roundtrip.saved[0], all[1]);
  assert.equal(toggleSaved(lib, all[1]).saved.length, 0);
});
test("Day changes at local midnight and morning/evening lists remain independent", () => {
  const before = localDay(new Date(2026, 11, 31, 23, 59)),
    after = localDay(new Date(2027, 0, 1, 0, 0));
  assert.equal(after, "2027-01-01");
  const lib = mark(initial(), before, "am1");
  assert.equal(lib.done[after], undefined);
  assert.equal(mark(lib, before, "am1").done[before].length, 0);
  assert.equal(withSteps(lib, 0, []).steps[1].length, 3);
});
test("Only the 31 latest active dates are retained across month and year boundaries", () => {
  let lib = initial();
  for (let day = 1; day <= 40; day++)
    lib = mark(lib, localDay(new Date(2026, 11, day, 12)), "am1");
  const days = Object.keys(lib.done).sort();
  assert.equal(days.length, 31);
  assert.equal(days[0], "2026-12-10");
  assert.equal(days.at(-1), "2027-01-09");
  const next = mark(lib, days[1], "pm2");
  assert.deepEqual(next.done[days[1]], ["am1", "pm2"]);
  assert.deepEqual(lib.done[days[1]], ["am1"]);
});
test("Unmatched searches make no request, and results never send keywords or credentials", async (t) => {
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(new URL(url));
    assert.equal(init.credentials, "omit");
    return Response.json([]);
  });
  const signal = new AbortController().signal;
  await fetchFeed(1, "", "noSuchKeyword_903012", signal);
  assert.equal(calls.length, 0);
  await fetchFeed(1, "איפור", "גבות", signal);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].origin, "https://blogs.donnaalxia.com");
  assert.equal(calls[0].searchParams.has("search"), false);
  assert.match(calls[0].searchParams.get("include")!, /^[0-9,]+$/);
  assert.doesNotMatch(decodeURI(calls[0].href), /גבות|איפור/);
});
test("Feed rejects malformed results and server failures so the reader can fall back to local content", async (t) => {
  const request = () => fetchFeed(1, "", "", new AbortController().signal);
  let status = 200;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: true }, { status }),
  );
  await assert.rejects(request(), /Invalid feed/);
  status = 503;
  await assert.rejects(request(), /Feed unavailable/);
});
test("WordPress parser rejects foreign links and protected content, excludes scripts and decodes text", () => {
  const input = {
    id: 1,
    title: { rendered: "יופי &amp; טיפוח" },
    categories: [453],
    date: "2026-12-01",
    link: "https://blogs.donnaalxia.com/test/",
    content: {
      rendered:
        '<h2>פרק</h2><script>bad()</script><img src="https://invalid.tld/photo"><p>' +
        "טקסט ".repeat(25) +
        "</p><ul><li>סוף</li></ul>",
    },
  };
  const s = story(input)!;
  assert.equal(s.title, "יופי & טיפוח");
  assert.equal(s.topic, "איפור");
  assert.equal(s.image, undefined);
  assert.deepEqual(
    s.blocks.map((b) => b.kind),
    ["title", "para", "item"],
  );
  assert.equal(
    story({ ...input, link: "https://blogs.donnaalxia.com.evil.com/" }),
    null,
  );
  assert.equal(
    story({ ...input, content: { ...input.content, protected: true } }),
    null,
  );
});
test("an ad stands before the heading nearest to the middle of a long article, or nowhere", () => {
  const para = { kind: "para" as const, text: "א".repeat(500) };
  const head = { kind: "title" as const, text: "כותרת" };
  // Short articles have no ad inside.
  assert.equal(adSpot([para, head, para]), -1);
  assert.equal(adSpot([]), -1);
  // The third heading (index 6) is the nearest to the middle.
  assert.equal(adSpot([para, para, head, para, head, para, head, para, head, para, para, para]), 6);
  // A heading only at the start or the end is too far from the middle.
  assert.equal(adSpot([head, para, para, para, para, para]), -1);
  // Never between two headings that follow each other.
  assert.equal(adSpot([para, para, para, head, head, para, para, para]), 3);
});
