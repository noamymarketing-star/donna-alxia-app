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
  Sun,
  Moon,
} from "lucide-react-native";
import { SvgXml } from "react-native-svg";
import { covers } from "./covers";
import {
  Block,
  Library,
  Story,
  withSteps,
  toggleSaved,
  Part,
  partNames,
  adSpot,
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

export default function Reader({
  s,
  lib,
  update,
  a,
  close,
  notify,
}: {
  s: Story;
  lib: Library;
  update: Update;
  a: Actions;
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
  const [progress, setProgress] = useState(lib.progress[s.id] || 0);
  const restore = useRef(progress >= 0.97 ? 0 : progress);
  const bounds = useRef({ height: 0, content: 0 });
  function resume() {
    const { content, height } = bounds.current;
    if (content <= height || !height || !restore.current) return;
    const y = restore.current * (content - height);
    restore.current = 0;
    requestAnimationFrame(() =>
      scroll.current?.scrollTo({ y, animated: false }),
    );
  }
  function record({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
    ads.moved();
    const total = e.contentSize.height - e.layoutMeasurement.height;
    if (total > 0 && !restore.current) {
      const f = Math.min(1, Math.max(0, e.contentOffset.y / total));
      setProgress(f);
    }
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
        <Tap label="חזרה" action={finish} style={{ ...row, minHeight: 44 }}>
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
        scrollEventThrottle={120}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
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
        <View style={{ paddingHorizontal: 21, paddingTop: 20 }}>
          {s.blocks.map((b, i) => {
            if (b.kind === "photo")
              return (
                <Cover
                  key={i}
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
            if (b.kind === "drawing") return <Drawing key={i} b={b} size={size} />;
            if (b.kind === "title")
              return (
                <React.Fragment key={i}>
                  {i === spot && <Ad place="article" scroll={ads} />}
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
                </React.Fragment>
              );
            return (
              <Text
                selectable
                key={i}
                style={[
                  type,
                  {
                    fontSize: size,
                    lineHeight: Math.round(size * 1.68),
                    marginBottom: 14,
                  },
                  b.kind === "table" && {
                    backgroundColor: soft,
                    padding: 12,
                    borderRadius: 9,
                    fontSize: size - 1,
                  },
                ]}
              >
                {b.kind === "item" ? "•  " : ""}
                {b.text}
              </Text>
            );
          })}
          <Text style={[small, { marginVertical: 10 }]}>
            המידע במגזין כללי. לשאלות על טיפול רפואי יש לפנות לאשת או לאיש
            מקצוע.
          </Text>
          <Tap
            label="לכתבה המקורית באתר"
            action={() => openURL(s.url, notify)}
            style={{ ...row, gap: 7, minHeight: 44 }}
          >
            <ExternalLink color={wine} size={17} />
            <Text style={[strong, { color: wine }]}>לכתבה המקורית באתר</Text>
          </Tap>
          <Ad place="articleEnd" scroll={ads} />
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
                      minHeight: 44,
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
