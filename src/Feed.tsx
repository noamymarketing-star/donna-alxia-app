import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Keyboard,
  AppState,
} from "react-native";
import { Search, X, ArrowLeft, RefreshCw } from "lucide-react-native";
import { Story, fetchFeed, unique, filterStories, topics } from "./model";
import { cachedHome, rememberHome } from "./store";
import { Ad, useAdScroll } from "./ads";
import {
  Actions,
  Bar,
  Chips,
  Row,
  Hero,
  Duo,
  Cover,
  Tap,
  Icon,
  CTA,
  Blank,
  archive,
  byId,
  type,
  typed,
  small,
  title,
  strong,
  row,
  spread,
  field,
  center,
  wine,
  muted,
  soft,
  white,
  palette,
  border,
  touch,
} from "./ui";

type FeedProps = {
  home: boolean;
  focus: boolean;
  topic: string;
  setTopic: (t: string) => void;
  query: string;
  setQuery: (q: string) => void;
  a: Actions;
  saved: Story[];
  discover: (t?: string) => void;
};
const spotlight = [42751, 42822, 42741, 42906, 40741, 42804, 42627, 42759].map(
  byId,
);
const editor = [42804, 42741, 42627, 42906].map(byId);
type FeedData = {
  items: Story[];
  status: "loading" | "ready" | "offline";
  page: number;
  more: boolean;
};
const empty: FeedData = { items: [], status: "loading", page: 0, more: true };
const newest = (stories: Story[]) =>
  [...stories].sort((x, y) => y.date.localeCompare(x.date));
// The first page of each topic, as the site last gave it since the app opened.
const topicPages = new Map<string, Story[]>();
// The front page opens with the last issue the reader saw while the newest one loads. A topic
// opens with its newest known articles, so the cover story does not change under the finger.
const opening = (home: boolean, topic: string, q: string): FeedData => {
  const items = q
    ? undefined
    : topic
      ? (topicPages.get(topic) ??
        newest(filterStories(unique(cachedHome() ?? [], archive), topic, "")))
      : home
        ? cachedHome()
        : undefined;
  return items?.length ? { ...empty, items, page: 1 } : empty;
};
const STALE = 10 * 60 * 1000;

export default function Feed({
  home,
  focus,
  topic,
  setTopic,
  query,
  setQuery,
  a,
  saved,
  discover,
}: FeedProps) {
  const q = query.trim();
  const [feed, setFeed] = useState<FeedData>(() => opening(home, topic, q));
  const [refresh, reload] = useState(0);
  const [pulled, setPulled] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const loaded = useRef(0);
  const ads = useAdScroll();
  const pageRef = useRef(page);
  pageRef.current = page;
  const browse = !home && !topic && !q;
  // Another topic or search changes the page at once, before the next picture is drawn: otherwise
  // the articles of the topic just left would flash under the new one's name.
  const view = [home, topic, q].join("|");
  const [shown, show] = useState(view);
  if (shown !== view) {
    show(view);
    setLimit(15);
    setPage(1);
    setFeed(opening(home, topic, q));
  }
  useLayoutEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [view]);
  // Coming back to the app after a while fetches the newest articles without a pull.
  useEffect(() => {
    if (browse) return;
    const watcher = AppState.addEventListener("change", (s) => {
      // Stale after 10 minutes, or never loaded (opened offline): refresh the first page.
      if (s === "active" && pageRef.current === 1 && Date.now() - loaded.current > STALE) {
        reload((v) => v + 1);
      }
    });
    return () => watcher.remove();
  }, [browse]);
  useEffect(() => {
    if (browse || q.length === 1) {
      setFeed({ ...empty, status: "ready", more: false });
      return;
    }
    const controller = new AbortController();
    let live = true;
    setFeed((prev) => ({ ...prev, status: "loading" }));
    let expiry: ReturnType<typeof setTimeout>;
    const wait = setTimeout(
      () => {
        expiry = setTimeout(() => controller.abort(), 12000);
        fetchFeed(page, topic, q, controller.signal)
          .then((r) => {
            if (!live) return;
            loaded.current = Date.now();
            if (home && !topic && !q && page === 1 && r.items.length)
              rememberHome(r.items);
            if (topic && !q && page === 1 && r.items.length)
              topicPages.set(topic, r.items);
            if (live)
              setFeed((prev) => ({
                items: page === 1 ? r.items : unique(prev.items, r.items),
                status: "ready",
                more: r.more,
                page,
              }));
          })
          .catch(() => {
            if (live) setFeed((prev) => ({ ...prev, status: "offline" }));
          })
          .finally(() => {
            clearTimeout(expiry);
            if (live) setPulled(false);
          });
      },
      q ? 450 : 0,
    );
    return () => {
      live = false;
      clearTimeout(wait);
      clearTimeout(expiry);
      controller.abort();
    };
  }, [page, topic, q, refresh, browse]);
  // Site articles first (newest first), then the bundled issue and saved copies, newest first too.
  const stories = useMemo(
    () =>
      unique(
        feed.items,
        newest(filterStories(unique(saved, archive), topic, q)),
      ),
    [feed.items, saved, topic, q],
  );
  // The cover story is the newest article from the site; the curated one stands in offline.
  const featured = home
    ? (feed.items[0] ??
      spotlight.find((s) => !topic || s.topic === topic) ??
      stories[0])
    : undefined;
  const picks = home && !topic ? editor.slice(0, 2) : [];
  const list = stories.filter(
    (s) => s.id !== featured?.id && !picks.some((p) => p.id === s.id),
  );
  const isBusy = feed.status === "loading";
  const retry = () => {
    if (page !== 1) setPage(1);
    else reload((v) => v + 1);
  };
  const searchInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <View style={{ flex: 1 }}>
      {!home && (
        <View
          style={[
            row,
            {
              marginHorizontal: 17,
              marginTop: 9,
              marginBottom: 6,
              paddingHorizontal: 11,
              backgroundColor: palette.fieldBg,
              borderRadius: 14,
              gap: 9,
              minHeight: 51,
            },
          ]}
        >
          <Search size={21} color={muted} />
          <TextInput
            style={[typed, { padding: 0, flex: 1, minHeight: touch(46) }]}
            ref={searchInput}
            accessibilityLabel="חיפוש כתבות"
            autoFocus={focus}
            placeholder="מה תרצי לקרוא?"
            placeholderTextColor={muted}
            value={query}
            maxLength={70}
            onChangeText={(v) => {
              setQuery(v);
              setPage(1);
            }}
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
          />
          {!!query && (
            <Icon
              name={X}
              label="ניקוי החיפוש"
              size={19}
              action={() => {
                setQuery("");
                searchInput.current?.focus();
              }}
            />
          )}
        </View>
      )}
      {!browse && (
        <Chips
          value={topic}
          change={(t) => {
            setTopic(t);
            setPage(1);
            Keyboard.dismiss();
          }}
        />
      )}
      <ScrollView
        ref={scroll}
        onScroll={ads.moved}
        scrollEventThrottle={200}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={
          browse ? undefined : (
            <RefreshControl
              refreshing={pulled && isBusy}
              tintColor={wine}
              onRefresh={() => {
                setPulled(true);
                retry();
              }}
            />
          )
        }
      >
        {browse ? (
          <View>
            <Bar name="לפי נושא" />
            <View
              style={{
                ...row,
                alignItems: "flex-start",
                flexWrap: "wrap",
                justifyContent: "space-between",
                paddingHorizontal: 16,
                rowGap: 15,
              }}
            >
              {topics.map((t) => (
                <Tap
                  key={t.name}
                  label={t.name}
                  action={() => {
                    setTopic(t.name);
                    Keyboard.dismiss();
                  }}
                  style={{ width: "48%" }}
                >
                  <Cover
                    story={byId(t.cover)}
                    style={{
                      width: "100%",
                      aspectRatio: 1.45,
                      borderRadius: 16,
                    }}
                  />
                  <View
                    style={[spread, { paddingHorizontal: 4, paddingTop: 6, gap: 6 }]}
                  >
                    <Text style={[strong, { flexShrink: 1 }]}>{t.name}</Text>
                    <ArrowLeft color={wine} size={18} />
                  </View>
                </Tap>
              ))}
            </View>
            <Bar name="רעיונות לחיפוש" />
            <View
              style={[row, { flexWrap: "wrap", gap: 8, paddingHorizontal: 16 }]}
            >
              {["גבות", "קרם לחות", "תלתלים", "מייקאפ", "רטינול", "שפתון"].map(
                (t) => (
                  <Tap
                    label={t}
                    key={t}
                    action={() => {
                      setQuery(t);
                      Keyboard.dismiss();
                    }}
                    style={{
                      paddingHorizontal: 15,
                      ...center,
                      minHeight: touch(44),
                      borderWidth: 1,
                      borderColor: border,
                      borderRadius: 25,
                    }}
                  >
                    <Text style={type}>{t}</Text>
                  </Tap>
                ),
              )}
            </View>
          </View>
        ) : (
          <>
            {feed.status === "offline" && (
              <Tap
                label="ניסיון חוזר"
                action={retry}
                style={{
                  ...row,
                  marginHorizontal: 17,
                  borderRadius: 12,
                  gap: 12,
                  backgroundColor: soft,
                  padding: 11,
                  marginBottom: 9,
                  // One line of text leaves this a little short for Android.
                  minHeight: touch(0),
                }}
              >
                <Text style={[small, { flex: 1, color: wine }]}>
                  לא הצלחנו לעדכן מהאתר. מוצגות כתבות זמינות במכשיר.
                </Text>
                <RefreshCw size={18} color={wine} />
              </Tap>
            )}
            {featured && <Hero s={featured} a={a} />}
            {picks.length > 0 && (
              <>
                <Bar
                  name="בחירת המערכת"
                  link="לכל הנושאים"
                  action={() => discover()}
                />
                <Duo stories={picks} a={a} />
              </>
            )}
            {(list.length > 0 || !home) && (
              <Bar
                name={
                  home
                    ? topic
                      ? "עוד בנושא"
                      : "חדש במגזין"
                    : q
                      ? "תוצאות החיפוש"
                      : topic
                }
              />
            )}
            {list.slice(0, limit).map((s, i) => (
              <React.Fragment key={s.id}>
                {/* One ad, after the first screen of articles. Search results have none. */}
                {i === (home ? 5 : 8) && !q && <Ad place="list" scroll={ads} />}
                <Row s={s} a={a} />
              </React.Fragment>
            ))}
            {!stories.length && !isBusy && (
              <Blank
                name="לא נמצאו כתבות"
                body={
                  feed.status === "offline"
                    ? "כשתחזרי לרשת תוכלי לחפש גם באתר."
                    : "נסי לכתוב מילה אחרת או לבחור נושא נוסף."
                }
              >
                <CTA label="לכל הנושאים" action={() => discover()} />
              </Blank>
            )}
            {isBusy ? (
              <ActivityIndicator color={wine} style={{ marginTop: 18 }} />
            ) : (
              (list.length > limit ||
                (feed.more && feed.status === "ready")) && (
                <View style={{ marginHorizontal: 18, marginTop: 19 }}>
                  <CTA
                    ghost
                    label="עוד כתבות"
                    action={() => {
                      setLimit((l) => l + 12);
                      if (feed.more) setPage(feed.page + 1);
                    }}
                  />
                </View>
              )
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
