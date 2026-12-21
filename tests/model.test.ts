import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adSpot,
  address,
  articleAt,
  fetchStory,
  placeOf,
  offsetOf,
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
const post = (html: string) =>
  story({
    id: 1,
    title: { rendered: "כתבה" },
    link: "https://blogs.donnaalxia.com/a/",
    categories: [451],
    date: "2026-12-01T10:00:00",
    content: { rendered: html + "<p>" + "מילה ".repeat(30) + "</p>" },
  })!.blocks;
const art = (inside = '<path d="M0 0h9"/>', label = ' aria-label="קווים קצרים"') =>
  `<svg role="img"${label} viewBox="0 0 340 118" width="340" height="118" style="margin:0 auto">${inside}</svg>`;
test("A drawing in an article is kept with its description and the names under its parts", () => {
  const blocks = post(
    `<div><p>${art()}</p><div aria-hidden="true" style="display:flex"><span>משיכות</span><span>פס</span></div>` +
      `<div>הסבר על <strong>הציור</strong> במשפט אחד.</div></div>`,
  );
  assert.equal(blocks[0].kind, "drawing");
  assert.equal(blocks[0].text, "קווים קצרים");
  assert.equal(blocks[0].svg, '<svg viewBox="0 0 340 118"><path d="M0 0h9"/></svg>');
  assert.equal(blocks[0].ratio, 2.881);
  assert.deepEqual(blocks[0].labels, ["משיכות", "פס"]);
  assert.deepEqual(blocks[1], { kind: "para", text: "הסבר על הציור במשפט אחד." });
  const figure = post(`<figure>${art()}<figcaption>הסבר מתחת</figcaption></figure>`);
  assert.deepEqual(figure[1], { kind: "para", text: "הסבר מתחת" });
});
test("Only plain drawings are shown: no scripts, links, outside pictures, hidden art or icons", () => {
  for (const bad of [
    art("<script>x()</script>"),
    art('<a href="https://example.com"><path d="M0 0"/></a>'),
    art('<image href="https://example.com/a.png"/>'),
    art('<path d="M0 0" onclick="x()"/>'),
    art('<path fill="url(https://example.com/a)" d="M0 0"/>'),
    art("<foreignObject><p>x</p></foreignObject>"),
    art(undefined, ""),
    art(undefined, ' aria-hidden="true" aria-label="קישוט"'),
    '<svg aria-label="סמל" viewBox="0 0 24 24"><path d="M0 0"/></svg>',
  ])
    assert.ok(!post(bad).some((b) => b.kind === "drawing"), bad);
  assert.ok(post(art('<g fill="url(#g1)"><path d="M0 0"/></g>'))[0].kind === "drawing");
});
test("Words, bold text and links side by side stay one sentence; a line break starts a new one", () => {
  const blocks = post('<div>קראי <b>גם</b> <a href="/b/">את המדריך</a>.<br>שורה שנייה</div>');
  assert.deepEqual(blocks.slice(0, 2).map((b) => b.text), ["קראי גם את המדריך.", "שורה שנייה"]);
});
test("The bundled brow guide has its two drawings", () => {
  const guide = all.find((s) => s.id === 42751)!;
  assert.equal(guide.blocks.filter((b) => b.kind === "drawing").length, 2);
});
test("A link keeps its exact words; a comma right after it gets no space", () => {
  const [b] = post(
    '<p>לפי <a href="https://www.aad.org/public/">AAD  ממליצה </a>, ו<a href="/other/#part">מדריך נוסף</a> .</p>',
  );
  assert.equal(b.text, "לפי AAD ממליצה, ומדריך נוסף.");
  assert.deepEqual(
    b.links!.map((l) => [b.text.slice(l.at, l.to), l.url]),
    [
      ["AAD ממליצה", "https://www.aad.org/public/"],
      ["מדריך נוסף", "https://blogs.donnaalxia.com/other/#part"],
    ],
  );
});
test("Only secure pages open from an article; paid links stay plain words", () => {
  for (const bad of [
    "http://example.com/", "javascript:alert(1)", "#part", "", "//evil.tld/x", "mailto:a@b.co",
    "https://amzn.to/abc", "https://www.amazon.com/dp/1", "https://amazon.co.uk", "https://user@evil.tld/",
  ])
    assert.equal(address(bad), undefined, bad);
  assert.equal(address("https://example.com/", "nofollow sponsored"), undefined);
  assert.equal(address("https://example.com"), "https://example.com");
  assert.equal(post('<p>מוצר <a href="https://amzn.to/abc">באמזון</a></p>')[0].links, undefined);
});
test("Each table row carries its column names, and an empty cell keeps its place", () => {
  const rows = post(
    "<table><caption>השוואה</caption><thead><tr><th>סוג</th><th>מתאים ל</th><th>להימנע</th></tr></thead>" +
      '<tbody><tr><td>גלי</td><td></td><td>שמן <a href="/oil/">כבד</a></td></tr></tbody></table>',
  );
  assert.deepEqual(rows.slice(0, 2).map((b) => [b.kind, b.text]), [
    ["para", "השוואה"],
    ["table", "גלי  ·  שמן כבד"],
  ]);
  assert.deepEqual(rows[1].heads, ["סוג", "מתאים ל", "להימנע"]);
  assert.deepEqual(rows[1].cells!.map((c) => c.text), ["גלי", "", "שמן כבד"]);
  assert.equal(rows[1].cells![2].links!.length, 1);
});
test("A link to another article is recognised by its address, in any spelling, and by nothing else", () => {
  const guide = all.find((s) => s.id === 42751)!;
  assert.equal(articleAt(guide.url), 42751);
  assert.equal(articleAt(decodeURIComponent(guide.url) + "?x=1#top"), 42751);
  assert.equal(articleAt(guide.url.toUpperCase().replace(/^HTTPS:..BLOGS.DONNAALXIA.COM/, "https://blogs.donnaalxia.com")), 42751);
  assert.equal(articleAt("https://blogs.donnaalxia.com/"), undefined);
  assert.equal(articleAt("https://blogs.donnaalxia.com/category/x/"), undefined);
  assert.equal(articleAt("https://blogs.donnaalxia.com/%E0%A4%A"), undefined);
  assert.equal(articleAt(guide.url.replace("blogs.", "evil.")), undefined);
});
test("A linked article is asked for by its number only; one that is gone gives nothing", async (t) => {
  let asked = "";
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    asked = url;
    assert.equal(init.credentials, "omit");
    return Response.json([]);
  });
  assert.equal(await fetchStory(42751, new AbortController().signal), undefined);
  assert.equal(new URL(asked).searchParams.get("include"), "42751");
});
test("The bundled articles hold no space before a comma, and their links and rows are whole", () => {
  for (const s of all)
    for (const b of s.blocks) {
      assert.doesNotMatch(b.text, /\s[,.;:!?](\s|$)/, String(s.id));
      for (const l of b.links ?? []) assert.ok(l.at < l.to && l.to <= b.text.length && address(l.url));
      if (b.kind === "table") assert.ok(b.cells!.some((c) => c.text));
    }
});
test("The place in an article is the same paragraph with ads, without them and with only one", () => {
  // The same page: 6000 of text and two ads of 300, one at 2500 and one near the end.
  const none = [{ y: 2500, height: 0 }, { y: 5400, height: 0 }];
  const both = [{ y: 2500, height: 300 }, { y: 5700, height: 300 }];
  const last = [{ y: 2500, height: 0 }, { y: 5400, height: 300 }];
  for (const text of [0, 700, 2499, 2600, 5000, 5300]) {
    const withAds = text + (text > 2500 ? 300 : 0);
    const place = placeOf(withAds, 5600, both);
    assert.ok(Math.abs(offsetOf(place, 5000 + 0, none) - Math.min(5000, text)) < 0.01, String(text));
    assert.ok(Math.abs(offsetOf(place, 5300, last) - Math.min(5000, text)) < 0.01, String(text));
    if (text <= 5000) assert.ok(Math.abs(offsetOf(place, 5600, both) - withAds) < 0.01, String(text));
  }
  assert.equal(placeOf(5600, 5600, both), 1);
  assert.equal(placeOf(50, 0, []), 0);
});
