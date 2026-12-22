import React, { useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Share,
  Platform,
  BackHandler,
  TextInput,
  Keyboard,
  KeyboardAvoidingView,
  NativeSyntheticEvent,
  NativeScrollEvent,
  AppState,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ChevronRight,
  Share2,
  Type,
  Minus,
  Plus,
  ExternalLink,
  ChevronLeft,
  Sun,
  Moon,
} from "lucide-react-native";
import { SvgXml } from "react-native-svg";
import { covers } from "./covers";
import {
  Block,
  Words,
  articleAt,
  Library,
  Story,
  withSteps,
  toggleSaved,
  Part,
  partNames,
  adSpot,
  Box,
  placeOf,
  offsetOf,
} from "./model";
import { Ad, useAdScroll } from "./ads";
import {
  Actions,
  Save,
  Cover,
  Icon,
  Tap,
  CTA,
  type,
  title,
  strong,
  small,
  field,
  useFormAboveKeyboard,
  keyboardRoom,
  row,
  spread,
  ink,
  wine,
  surface,
  soft,
  muted,
  border,
  openURL,
  touch,
} from "./ui";
import { nextStep, Update } from "./Routine";

// A drawing from the article, on the same light paper as on the site: its dark lines must stay
// visible when the phone is in dark mode.
const paper = "#fcf7f3";
function Drawing({ b, size }: { b: Block; size: number }) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={[b.text, ...(b.labels ?? [])].join(". ")}
      style={{
        backgroundColor: paper,
        borderRadius: 14,
        padding: 12,
        gap: 8,
        marginTop: 4,
        marginBottom: 14,
      }}
    >
      <View style={{ width: "100%", aspectRatio: b.ratio }}>
        <SvgXml
          xml={b.svg!}
          width="100%"
          height="100%"
          fontFamily={type.fontFamily}
          onError={() => {}}
        />
      </View>
      {b.labels && (
        <View style={{ flexDirection: "row" }}>
          {b.labels.map((name, i) => (
            <Text
              key={i}
              style={[
                strong,
                {
                  flex: 1,
                  textAlign: "center",
                  color: "#392832",
                  fontSize: size - 3,
                  lineHeight: Math.round((size - 3) * 1.4),
                },
              ]}
            >
              {name}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

type Follow = (url: string) => void;
// A sentence with its links. VoiceOver and TalkBack offer each link inside it by itself.
function linked({ text, links = [] }: Words, follow: Follow) {
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const { at, to, url } of links) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <Text
        key={at}
        accessibilityRole="link"
        onPress={() => follow(url)}
        style={{ color: wine, textDecorationLine: "underline" }}
      >
        {text.slice(at, to)}
      </Text>,
    );
    from = to;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}
// A line that is all one link, as in the "keep reading" lists: a full row is easier to touch.
function LinkRow({ b, size, follow }: { b: Block; size: number; follow: Follow }) {
  const { url } = b.links![0];
  const Glyph = articleAt(url) ? ChevronLeft : ExternalLink;
  return (
    <Tap
      label={b.text}
      action={() => follow(url)}
      style={{
        ...spread,
        gap: 12,
        minHeight: 48,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: border,
      }}
    >
      <Text
        style={[
          strong,
          { flex: 1, color: wine, fontSize: size, lineHeight: Math.round(size * 1.45) },
        ]}
      >
        {b.text}
      </Text>
      <Glyph size={18} color={wine} />
    </Tap>
  );
}
// A table does not fit the width of a phone. Each of its rows is a card: the first cell is its
// name, and every other cell comes with the name of its column.
function TableRow({ b, size, follow }: { b: Block; size: number; follow: Follow }) {
  const [first, ...rest] = b.cells!;
  const lines = rest
    .map((cell, i) => ({ cell, head: b.heads?.[i + 1] ?? "" }))
    .filter(({ cell }) => cell.text);
  const text = { fontSize: size - 1, lineHeight: Math.round((size - 1) * 1.5) };
  return (
    <View
      // Read as one: "name. column: value. ..." A card with links stays open to reach them.
      accessible={!b.cells!.some((c) => c.links)}
      accessibilityLabel={[
        first.text,
        ...lines.map(({ cell, head }) => (head ? head + ": " : "") + cell.text),
      ]
        .filter(Boolean)
        .join(". ")}
      style={{
        backgroundColor: soft,
        borderRadius: 14,
        paddingHorizontal: 15,
        paddingVertical: 13,
        gap: 5,
        marginBottom: 10,
      }}
    >
      {!!first.text && (
        <Text style={[strong, { fontSize: size, lineHeight: Math.round(size * 1.45) }]}>
          {linked(first, follow)}
        </Text>
      )}
      {lines.map(({ cell, head }, i) => (
        <Text key={i} style={[type, text]}>
          {!!head && <Text style={{ color: muted }}>{head + ": "}</Text>}
          {linked(cell, follow)}
        </Text>
      ))}
    </View>
  );
}

const column = { paddingHorizontal: 21 };
function Piece({ b, s, size, follow }: { b: Block; s: Story; size: number; follow: Follow }) {
  if (b.kind === "photo")
    return (
      <Cover
        story={s}
        src={b.src}
        alt={b.text}
        style={{
          aspectRatio: 1.5,
          width: "100%",
          borderRadius: 14,
          marginVertical: 14,
        }}
      />
    );
  if (b.kind === "drawing") return <Drawing b={b} size={size} />;
  if (b.kind === "title")
    return (
      <Text
        accessibilityRole="header"
        selectable
        style={[
          title,
          {
            fontSize: size + 7,
            lineHeight: size + 14,
            marginTop: 14,
            marginBottom: 9,
          },
        ]}
      >
        {b.text}
      </Text>
    );
  if (b.cells?.length) return <TableRow b={b} size={size} follow={follow} />;
  if (b.links?.length === 1 && b.links[0].at === 0 && b.links[0].to === b.text.length)
    return <LinkRow b={b} size={size} follow={follow} />;
  return (
    <Text
      selectable
      style={[
        type,
        {
          fontSize: size,
          lineHeight: Math.round(size * 1.68),
          marginBottom: 14,
        },
        // A row that was saved by an earlier version of the app.
        b.kind === "table" && {
          backgroundColor: soft,
          padding: 12,
          borderRadius: 9,
          fontSize: size - 1,
        },
      ]}
    >
      {b.kind === "item" ? "•  " : ""}
      {linked(b, follow)}
    </Text>
  );
}

export default function Reader({
  s,
  at,
  lib,
  update,
  a,
  onLink,
  close,
  notify,
}: {
  s: Story;
  /** The place to return to, after an article that was opened from this one. */
  at?: number;
  lib: Library;
  update: Update;
  a: Actions;
  /** Opens a link: another article in the app, any other page in the browser. `from` is the place
   * in this article to return to. */
  onLink: (url: string, from: number) => void;
  close: () => void;
  notify: (t: string) => void;
}) {
  const [options, setOptions] = useState(false);
  const [draft, setDraft] = useState("");
  const [part, choose] = useState<Part>(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const showForm = useFormAboveKeyboard(scroll, input);
  const insets = useSafeAreaInsets();
  const ads = useAdScroll();
  const spot = React.useMemo(() => adSpot(s.blocks), [s]);
  const [progress, setProgress] = useState(at ?? (lib.progress[s.id] || 0));
  const restore = useRef(at === undefined && progress >= 0.97 ? 0 : progress);
  const bounds = useRef({ height: 0, content: 0 });
  const adBoxes = useRef<Record<string, Box>>({});
  const adBox = (place: "article" | "articleEnd") => (
    <View
      style={column}
      onLayout={({ nativeEvent: { layout } }) => {
        adBoxes.current[place] = { y: layout.y, height: layout.height };
      }}
    >
      <Ad place={place} scroll={ads} />
    </View>
  );
  function resume() {
    const { content, height } = bounds.current;
    if (content <= height || !height || !restore.current) return;
    const y = offsetOf(restore.current, content - height, Object.values(adBoxes.current));
    restore.current = 0;
    requestAnimationFrame(() =>
      scroll.current?.scrollTo({ y, animated: false }),
    );
  }
  function record({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
    ads.moved();
    const total = e.contentSize.height - e.layoutMeasurement.height;
    if (total > 0 && !restore.current)
      setProgress(placeOf(e.contentOffset.y, total, Object.values(adBoxes.current)));
  }
  function keep(f: number) {
    update((l) =>
      l.progress[s.id] === f ? l : { ...l, progress: { ...l.progress, [s.id]: f } },
    );
  }
  function finish() {
    keep(progress);
    close();
  }
  function follow(url: string) {
    keep(progress);
    onLink(url, progress);
  }
  // If the reader leaves the app mid-article, the place is kept even if iOS closes it later.
  const latest = useRef(progress);
  latest.current = progress;
  React.useEffect(() => {
    const watcher = AppState.addEventListener("change", (state) => {
      if (state !== "active") keep(latest.current);
    });
    return () => watcher.remove();
  }, [s.id]);
  React.useEffect(() => {
    if (Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      finish();
      return true;
    });
    return () => back.remove();
  }, [s.id, progress, close]);
  function addStep() {
    const label = draft.trim();
    if (!label) {
      notify("כתבי את השלב שתרצי להוסיף");
      return;
    }
    const step = nextStep(label, s.id);
    update((l) =>
      withSteps(
        l.saved.some((i) => i.id === s.id) ? l : toggleSaved(l, s),
        part,
        [...l.steps[part], step],
      ),
    );
    setDraft("");
    Keyboard.dismiss();
    notify("הכתבה נשמרה והשלב נוסף לשגרת ה" + partNames[part]);
  }
  async function share() {
    try {
      if (Platform.OS === "web") {
        if (navigator.share)
          await navigator.share({ title: s.title, url: s.url });
        else if (navigator.clipboard) {
          await navigator.clipboard.writeText(s.url);
          notify("הקישור הועתק");
        } else openURL(s.url, notify);
      } else if (Platform.OS === "android") {
        await Share.share({ title: s.title, message: s.title + "\n" + s.url });
      } else await Share.share({ message: s.title, url: s.url });
    } catch (e) {
      if ((e as Error).name !== "AbortError") notify("לא ניתן לשתף כרגע");
    }
  }
  const size = lib.size;
  function resize(delta: number) {
    update((l) => ({ ...l, size: Math.max(16, Math.min(26, l.size + delta)) }));
  }
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={keyboardRoom}
      // The keyboard's position is measured from the top of the screen, this view's from below
      // the status bar.
      keyboardVerticalOffset={insets.top}
    >
      <View style={[spread, { paddingHorizontal: 9, height: 55 }]}>
        <Tap label="חזרה" action={finish} style={{ ...row, minHeight: touch(44) }}>
          <ChevronRight color={ink} size={25} />
          <Text style={type}>חזרה</Text>
        </Tap>
        <View style={row}>
          <Icon
            name={Type}
            label="גודל הכתב"
            action={() => setOptions(!options)}
          />
          <Icon name={Share2} label="שיתוף כתבה" action={share} size={21} />
          <Save story={s} a={a} />
        </View>
      </View>
      {options && (
        <View
          style={[
            spread,
            {
              marginHorizontal: 18,
              paddingHorizontal: 12,
              backgroundColor: soft,
              borderRadius: 14,
              marginBottom: 9,
            },
          ]}
        >
          <Text style={strong}>גודל הכתב</Text>
          <View style={row}>
            <Icon label="הגדלה" name={Plus} action={() => resize(2)} />
            <Text style={type}>{size}</Text>
            <Icon label="הקטנה" name={Minus} action={() => resize(-2)} />
          </View>
        </View>
      )}
      <View
        style={{ backgroundColor: border, height: 3, alignItems: "flex-start" }}
      >
        <View
          style={{
            backgroundColor: wine,
            height: 3,
            width: `${progress * 100}%`,
          }}
        />
      </View>
      <ScrollView
        ref={scroll}
        onScroll={record}
        // Scroll reports are spaced out; these two make sure of the place where it stopped.
        onScrollEndDrag={record}
        onMomentumScrollEnd={record}
        scrollEventThrottle={120}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        // Another text size changes the height of everything above. The paragraph at the top of
        // the screen stays there, so the reader does not lose the place.
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onLayout={(e) => {
          bounds.current.height = e.nativeEvent.layout.height;
          resume();
          showForm();
        }}
        onContentSizeChange={(_, h) => {
          bounds.current.content = h;
          resume();
        }}
        contentContainerStyle={{ paddingBottom: 55 }}
      >
        <View
          style={{
            paddingHorizontal: 21,
            paddingTop: 23,
            gap: 10,
            paddingBottom: 20,
          }}
        >
          <Text style={[strong, { color: wine, fontSize: 14 }]}>
            {s.topic} • {s.minutes} דקות קריאה
          </Text>
          <Text
            accessibilityRole="header"
            style={[title, { fontSize: 32, lineHeight: 38 }]}
          >
            {s.title}
          </Text>
          <Text style={small}>
            {s.author} • {s.date.split("-").reverse().join(".")}
          </Text>
        </View>
        {(!!s.image || !!covers[s.id]) && (
          <Cover story={s} style={{ width: "100%", aspectRatio: 1.55 }} />
        )}
        <View style={{ height: 20 }} />
        {/* Each part stands directly in the page: that is how the page knows which one is on top. */}
        {s.blocks.map((b, i) => (
          <React.Fragment key={i}>
            {i === spot && adBox("article")}
            <View style={column}>
              <Piece b={b} s={s} size={size} follow={follow} />
            </View>
          </React.Fragment>
        ))}
        <View style={column}>
          <Text style={[small, { marginVertical: 10 }]}>
            המידע במגזין כללי. לשאלות על טיפול רפואי יש לפנות לאשת או לאיש
            מקצוע.
          </Text>
          <Tap
            label="לכתבה המקורית באתר"
            action={() => openURL(s.url, notify)}
            style={{ ...row, gap: 7, minHeight: touch(44) }}
          >
            <ExternalLink color={wine} size={17} />
            <Text style={[strong, { color: wine }]}>לכתבה המקורית באתר</Text>
          </Tap>
        </View>
        {adBox("articleEnd")}
        <View style={column}>
          <View
            style={{
              marginTop: 19,
              padding: 18,
              gap: 12,
              borderRadius: 18,
              backgroundColor: soft,
            }}
          >
            <Text accessibilityRole="header" style={[title, { fontSize: 24 }]}>
              מה אקח לשגרה שלי?
            </Text>
            <Text style={type}>
              הוסיפי שלב קצר. הכתבה תישמר לצדו כדי שתוכלי לחזור אליה.
            </Text>
            <TextInput
              ref={input}
              accessibilityLabel="שלב מהכתבה"
              style={field}
              placeholder="שם השלב"
              placeholderTextColor={muted}
              value={draft}
              onChangeText={setDraft}
              maxLength={80}
            />
            <View style={row}>
              {partNames.map((name, i) => {
                const Glyph = i === 0 ? Sun : Moon;
                return (
                  <Tap
                    key={name}
                    label={name}
                    selected={part === i}
                    action={() => choose(i as Part)}
                    style={{
                      ...row,
                      justifyContent: "center",
                      minHeight: touch(44),
                      gap: 7,
                      flex: 1,
                      backgroundColor: part === i ? surface : "transparent",
                      borderRadius: 12,
                    }}
                  >
                    <Glyph size={18} color={wine} />
                    <Text style={strong}>{name}</Text>
                  </Tap>
                );
              })}
            </View>
            <CTA label="הוספה לשגרה" action={addStep} icon={Plus} />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
