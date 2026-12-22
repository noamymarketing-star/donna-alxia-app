import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet as S,
  Pressable,
  TextStyle,
  ViewStyle,
  Linking,
  ScrollView,
  TextInput,
  Keyboard,
  useWindowDimensions,
  useColorScheme,
  Platform,
  DynamicColorIOS,
  Appearance,
  AccessibilityInfo,
} from "react-native";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import {
  Bookmark,
  ChevronLeft,
  ArrowLeft,
  Clock3,
  Check,
  type LucideIcon,
} from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { covers } from "./covers";
import { Story, topics, isFresh, fromApp } from "./model";
import issue from "./issue.json";

export const archive = issue as Story[];
export const byId = (id: number) => archive.find((s) => s.id === id)!;
// Each color has a light and a dark value. On iOS DynamicColorIOS follows the system appearance,
// also while the app is open; other platforms keep the light values. Every text pair passes WCAG
// AA in both (dark: text at least 6.8:1, the checkbox ring 4.3:1).
const tone = (light: string, dark: string) =>
  (Platform.OS === "ios" ? DynamicColorIOS({ light, dark }) : light) as unknown as string;
// Without this a phone in dark mode would mix Android's dark system parts (status bar icons, the
// browser sheet) with the light palette.
if (Platform.OS === "android") Appearance.setColorScheme("light");
export const palette = {
  ink: tone("#271921", "#F3EAEE"),
  wine: tone("#801E44", "#F29BBA"),
  soft: tone("#F8E9EE", "#2A1C22"),
  paper: tone("#FFFCFB", "#161012"),
  muted: tone("#6A5B62", "#B5A5AD"),
  border: tone("#EBDDE2", "#3B2B33"),
  /** Text and icons over photos: white in both appearances. */
  white: "#FFF",
  /** Fields, selected segments and unchecked boxes. */
  surface: tone("#FFF", "#221920"),
  /** Text and icons on a wine fill. */
  onWine: tone("#FFF", "#2B0E1A"),
  /** The brand wine on a white badge over a photo. */
  brand: "#801E44",
  fieldBg: tone("#F5EFF1", "#241A1F"),
  segBg: tone("#F4EAEE", "#2A1C22"),
  morning: tone("#F8E5DF", "#33231F"),
  evening: tone("#ECE5F4", "#241F33"),
  track: tone("#ffffffbf", "#ffffff26"),
  dayPartial: tone("#efbaca", "#7D3A57"),
  dayEmpty: tone("#ffffffa8", "#ffffff14"),
  ring: tone("#927F88", "#8C7A83"),
  chip: tone("#F5EEEF", "#2A1C22"),
  chipText: tone("#543746", "#E6D6DD"),
  float: tone("rgba(255,253,252,0.94)", "rgba(22,16,18,0.88)"),
};
export const {
  ink,
  wine,
  soft,
  muted,
  paper,
  border,
  white,
  surface,
  onWine,
  brand,
} = palette;
// In the app's right-to-left layout a row starts at the right. React Native swaps left and right
// there, so a side is written as start (right) or end (left).
export const row: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
};
export const spread: ViewStyle = { ...row, justifyContent: "space-between" };
export const center: ViewStyle = {
  alignItems: "center",
  justifyContent: "center",
};
export const type: TextStyle = {
  fontFamily: "Heebo",
  color: ink,
  writingDirection: "rtl",
  // No textAlign: in a right-to-left layout the natural alignment is the right edge, while an
  // explicit "right" is mirrored to the left edge by React Native on iOS.
  fontSize: 16,
};
export const strong: TextStyle = { ...type, fontFamily: "HeeboBold" };
export const title: TextStyle = {
  ...type,
  fontFamily: "Frank",
  fontSize: 29,
  lineHeight: 35,
};
export const small: TextStyle = {
  ...type,
  color: muted,
  fontSize: 13,
  lineHeight: 21,
};
// A text field is not mirrored like a Text: with no textAlign an empty one follows the keyboard's
// language, so an English keyboard sent the cursor and the placeholder to the left edge.
export const typed: TextStyle = { ...type, textAlign: "right" };
export const field: TextStyle = {
  ...typed,
  borderWidth: 1,
  borderColor: border,
  borderRadius: 14,
  paddingHorizontal: 14,
  paddingVertical: 11,
  backgroundColor: surface,
};
// The form stands at the end of its page, and the page can scroll to its end only after it has made
// room for the keyboard. That happens after both phones report the keyboard: the room is added by
// KeyboardAvoidingView, which waits for the same report, and on iOS also while the keyboard slides
// in. So the page scrolls at the report, again when its height changes (it calls the returned
// function), and once more 400 ms after the last of these. The last scroll is needed on Android too:
// React Native runs a scroll command before the other changes waiting with it, so the scroll at the
// height change can be measured against the old height and stop with the button behind the keyboard.
// A page already at its end does not move.
export function useFormAboveKeyboard(
  scroll: React.RefObject<React.ComponentRef<typeof ScrollView> | null>,
  input: React.RefObject<React.ComponentRef<typeof TextInput> | null>,
) {
  const again = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toEnd = () => {
    if (input.current?.isFocused()) scroll.current?.scrollToEnd({ animated: !motionless() });
  };
  const show = () => {
    toEnd();
    clearTimeout(again.current);
    again.current = setTimeout(toEnd, 400);
  };
  React.useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", show);
    return () => {
      shown.remove();
      clearTimeout(again.current);
    };
  }, []);
  return () => {
    if (Keyboard.isVisible()) show();
  };
}
/** Both phones lay the app out under the keyboard, so a page with a field makes room itself. */
export const keyboardRoom = Platform.OS === "web" ? undefined : ("padding" as const);
export const pressed = ({ pressed }: { pressed: boolean }) => ({
  opacity: pressed ? 0.64 : 1,
});
// Site pages open in an in-app Safari sheet, so the reader returns to the magazine with "Done".
export function openURL(url: string, fail: (s: string) => void) {
  const target = fromApp(url);
  // The Safari sheet takes plain color strings, not dynamic ones.
  const dark = Appearance.getColorScheme() === "dark";
  WebBrowser.openBrowserAsync(target, {
    controlsColor: dark ? "#F29BBA" : "#801E44",
    toolbarColor: dark ? "#161012" : "#FFFCFB",
    dismissButtonStyle: "done",
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  }).catch(() =>
    Linking.openURL(target).catch(() => fail("לא ניתן לפתוח את הקישור כרגע")),
  );
}
// "Reduce Motion" on iPhone, "Remove animations" on Android. It is asked once, when the app starts,
// and followed from then on. While it is on, nothing in the app fades or glides.
let still = false;
const watchers = new Set<() => void>();
function setStill(on: boolean) {
  still = on;
  watchers.forEach((tell) => tell());
}
AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
function watchStill(tell: () => void) {
  watchers.add(tell);
  return () => {
    watchers.delete(tell);
  };
}
export const motionless = () => still;
export const useStill = () => React.useSyncExternalStore(watchStill, motionless, motionless);
// The smallest side of something to press. Apple asks for 44 points and Android for 48 dp, so only
// Android grows: the iPhone keeps the size given here.
export const touch = (size: number) =>
  Platform.OS === "android" ? Math.max(size, 48) : size;
export function Tap({
  label,
  action,
  children,
  style,
  selected,
  value,
}: {
  label: string;
  action: () => void;
  children: React.ReactNode;
  style?: ViewStyle;
  selected?: boolean;
  /** Read after the label, such as a step's "בוצע". */
  value?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={value === undefined ? undefined : { text: value }}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={action}
      style={(s) => [style, pressed(s)]}
    >
      {children}
    </Pressable>
  );
}
export function Icon({
  name: Glyph,
  label,
  action,
  color = ink,
  size = 23,
  fill,
  style,
}: {
  name: LucideIcon;
  label: string;
  action: () => void;
  color?: string;
  size?: number;
  fill?: string;
  style?: ViewStyle;
}) {
  return (
    <Tap
      label={label}
      action={action}
      style={{ width: touch(44), height: touch(44), ...center, ...style }}
    >
      <Glyph
        size={size}
        color={color}
        strokeWidth={1.75}
        fill={fill || "none"}
      />
    </Tap>
  );
}
export function CTA({
  label,
  action,
  ghost = false,
  icon: Glyph,
}: {
  label: string;
  action: () => void;
  ghost?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <Tap
      action={action}
      label={label}
      style={{
        ...row,
        justifyContent: "center",
        gap: 8,
        minHeight: 49,
        paddingHorizontal: 17,
        paddingVertical: 8,
        borderRadius: 15,
        backgroundColor: ghost ? soft : wine,
      }}
    >
      {Glyph && <Glyph size={19} color={ghost ? wine : onWine} />}
      <Text style={[strong, { color: ghost ? wine : onWine }]}>{label}</Text>
    </Tap>
  );
}
export function Bar({
  name,
  action,
  link,
}: {
  name: string;
  action?: () => void;
  link?: string;
}) {
  // From the largest standard text size up, a heading and its link no longer fit side by side,
  // and squeezing the heading broke "בחירת המערכת" in the middle of a word. There the link goes
  // under the heading.
  const stack = useWindowDimensions().fontScale > 1.3;
  return (
    <View
      style={[
        stack ? { alignItems: "flex-start", gap: 4 } : spread,
        {
          marginTop: 18,
          marginBottom: 10,
          marginHorizontal: 19,
          minHeight: 43,
        },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[title, { fontSize: 26 }, !stack && { flex: 1 }]}
      >
        {name}
      </Text>
      {link && action && (
        <Tap
          label={link}
          action={action}
          style={{ ...row, gap: 5, minHeight: touch(44) }}
        >
          <Text style={[strong, { fontSize: 14, color: wine }]}>{link}</Text>
          <ChevronLeft size={16} color={wine} />
        </Tap>
      )}
    </View>
  );
}
export function Chips({
  value,
  change,
}: {
  value: string;
  change: (t: string) => void;
}) {
  const scroller = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const chips = ["", ...topics.map((t) => t.name)];
  // Offsets and chip positions are both counted from the left edge, in either layout direction.
  const spots = React.useRef<Record<string, { x: number; width: number }>>({});
  const widths = React.useRef({ view: 0, content: 0 });
  const chosen = React.useRef(value);
  chosen.current = value;
  // Brings the chosen topic to the middle of the bar, or as near as the bar's ends allow.
  const reveal = (animated: boolean) => {
    const spot = spots.current[chosen.current];
    const { view, content } = widths.current;
    if (!spot || !view || !content) return;
    const x = spot.x + spot.width / 2 - view / 2;
    scroller.current?.scrollTo({
      x: Math.max(0, Math.min(x, content - view)),
      animated,
    });
  };
  // Android reports sizes before the bar is on screen, and when a right-to-left bar appears it
  // jumps back to its right end. Two frames later it is in place and the position holds.
  const settle = () => {
    reveal(false);
    if (Platform.OS === "android")
      requestAnimationFrame(() => requestAnimationFrame(() => reveal(false)));
  };
  React.useEffect(() => reveal(!motionless()), [value]);
  return (
    <View style={{ minHeight: 53 }}>
      <ScrollView
        horizontal
        ref={scroller}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        onLayout={(e) => {
          widths.current.view = e.nativeEvent.layout.width;
          settle();
        }}
        onContentSizeChange={(width) => {
          widths.current.content = width;
          settle();
        }}
        contentContainerStyle={{
          alignItems: "center",
          paddingHorizontal: 16,
          gap: 7,
          paddingVertical: 2,
        }}
      >
        {chips.map((t) => (
          <View
            key={t}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              spots.current[t] = { x, width };
              if (t === value) settle();
            }}
          >
            <Tap
              label={t || "הכול"}
              selected={value === t}
              action={() => change(t)}
              style={{ minHeight: touch(44), ...center }}
            >
              <View
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 6,
                  borderRadius: 25,
                  backgroundColor: value === t ? wine : palette.chip,
                }}
              >
                <Text
                  style={[
                    strong,
                    {
                      fontSize: 14,
                      lineHeight: 22,
                      color: value === t ? onWine : palette.chipText,
                    },
                  ]}
                >
                  {t || "הכול"}
                </Text>
              </View>
            </Tap>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
// The smallest copy that fills the slot: ~300px for list rows, 768px for cards, the original
// as a fallback. If a smaller copy is missing on the site, the next one is tried.
// Pictures that were already on the screen. An article opened from a list shows the copy the
// reader has just seen until the large one arrives, instead of an empty box.
const seen = new Set<string>();
export function Cover({
  story,
  style,
  src,
  alt,
  size = "full",
}: {
  story: Story;
  style: ViewStyle;
  src?: string;
  alt?: string;
  size?: "thumb" | "wide" | "full";
}) {
  const [stage, setStage] = useState(0);
  const still = useStill();
  const local = !src ? covers[story.id] : undefined;
  const choices = src
    ? [src]
    : [
        size === "thumb" ? story.thumb : undefined,
        size !== "full" ? story.wide : undefined,
        story.image,
      ].filter((u, i, all): u is string => !!u && all.indexOf(u) === i);
  const remote = choices[stage];
  const preview =
    size === "full" && !src && !local && remote && !seen.has(remote)
      ? [story.wide, story.thumb].find((u) => u && u !== remote && seen.has(u))
      : undefined;
  const fallback = !local && !remote;
  const dark = useColorScheme() === "dark";
  return (
    <View style={[{ backgroundColor: soft, overflow: "hidden" }, style]}>
      {fallback ? (
        <LinearGradient
          colors={dark ? ["#2A1C22", "#3A2530"] : ["#FBEFF3", "#F1D5DF"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[S.absoluteFill, center, { gap: 2 }]}
        >
          <Text
            maxFontSizeMultiplier={1}
            style={[title, { color: wine, letterSpacing: -1 }]}
          >
            DA
          </Text>
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            style={[strong, { fontSize: 11, lineHeight: 15, color: wine }]}
          >
            {story.topic}
          </Text>
        </LinearGradient>
      ) : (
        <Image
          source={local ?? { uri: remote }}
          style={S.absoluteFill}
          contentFit="cover"
          // A picture already on the phone is shown at once; only a new download fades in.
          cachePolicy="memory-disk"
          transition={still ? null : { duration: 180, skipOnCacheHit: "all" }}
          placeholder={preview ? { uri: preview } : undefined}
          placeholderContentFit="cover"
          onLoad={() => remote && seen.add(remote)}
          recyclingKey={String(story.id) + (src ?? "")}
          onError={() => setStage((n) => n + 1)}
          accessible={!!alt}
          // A cover inside a labelled button is decorative: an empty label (alt="" on the web)
          // keeps screen readers quiet; iOS hides it through accessible={false}.
          accessibilityLabel={alt ?? ""}
        />
      )}
    </View>
  );
}
export type Actions = {
  open: (story: Story) => void;
  save: (story: Story) => void;
  has: (id: number) => boolean;
  progress: Record<number, number>;
};
export function Save({
  story: s,
  a,
  float = false,
}: {
  story: Story;
  a: Actions;
  float?: boolean;
}) {
  const active = a.has(s.id);
  return (
    <Tap
      label={(active ? "הסרת השמירה של " : "שמירת הכתבה ") + s.title}
      action={() => a.save(s)}
      selected={active}
      style={{
        width: touch(44),
        height: touch(44),
        ...center,
        // A larger box moves out toward the corner, so the circle on the picture stays put.
        ...(float
          ? { position: "absolute", end: 6 - (touch(44) - 44) / 2, top: 6 - (touch(44) - 44) / 2 }
          : {}),
      }}
    >
      <View
        style={[
          center,
          {
            height: float ? 34 : 40,
            width: float ? 34 : 40,
            borderRadius: 22,
            backgroundColor: float ? palette.float : "transparent",
          },
        ]}
      >
        <Bookmark
          color={active ? wine : ink}
          size={float ? 19 : 22}
          strokeWidth={1.7}
          fill={active ? wine : "none"}
        />
      </View>
    </Tap>
  );
}
function Meta({
  story: s,
  inverse = false,
}: {
  story: Story;
  inverse?: boolean;
}) {
  const color = inverse ? white : muted;
  return (
    <View style={[row, { gap: 5, flexWrap: "wrap" }]}>
      {isFresh(s.date) && (
        <View
          style={{
            backgroundColor: inverse ? white : wine,
            borderRadius: 7,
            paddingHorizontal: 7,
            marginEnd: 3,
          }}
        >
          <Text
            maxFontSizeMultiplier={1.3}
            style={[strong, { fontSize: 11, lineHeight: 18, color: inverse ? brand : onWine }]}
          >
            חדש
          </Text>
        </View>
      )}
      <Text style={[strong, { fontSize: 13, color: inverse ? white : wine }]}>
        {s.topic}
      </Text>
      <View
        style={{
          backgroundColor: color,
          height: 3,
          width: 3,
          borderRadius: 3,
          marginHorizontal: 3,
        }}
      />
      <Clock3 size={13} color={color} strokeWidth={1.7} />
      <Text style={[small, { fontSize: 12, color }]}>{s.minutes} דק׳</Text>
    </View>
  );
}
export const shortNames: Record<number, string> = {
  42751: "איך לצייר גבות בעיפרון שייראו טבעיות",
  42822: "מה באמת עוזר לרכך קמטים בצידי הפה?",
  42741: "שש תסרוקות קלות עם קליפס",
  42627: "איך לבחור את סוג המייקאפ שמתאים לך?",
  42804: "מה ניאצינמיד עושה לעור שלך?",
  42768: "חומצה גליקולית או לקטית? כך תבחרי",
  42906: "לק ג׳ל ואיך לשמור על הציפורניים",
  45149: "קרם או סרום רטינול? מה לבדוק לפני שקונים",
  42840: "איך לבחור תסרוקת לבת מצווה",
  40741: "דאודורנט ובושם, מה קודם?",
  42759: "ידיים יבשות וסדוקות בחורף",
  42807: "תסרוקות יפות וקלות לכל אורך שיער",
  42837: "צביעת גבות לבנות ובחירת הגוון הנכון",
};
export function Hero({ s, a }: { s: Story; a: Actions }) {
  return (
    <View style={{ marginHorizontal: 16, marginTop: 6, marginBottom: 3 }}>
      <Tap
        label={s.title}
        action={() => a.open(s)}
        style={{
          borderRadius: 24,
          overflow: "hidden",
          justifyContent: "flex-end",
          backgroundColor: ink,
          minHeight: 265,
        }}
      >
        <Cover key={s.id} story={s} size="wide" style={{ ...S.absoluteFill }} />
        <LinearGradient
          colors={[
            "rgba(31,12,19,0)",
            "rgba(28,11,19,0.18)",
            "rgba(24,6,13,0.87)",
          ]}
          locations={[0, 0.4, 1]}
          style={S.absoluteFill}
        />
        <View style={{ width: "100%", aspectRatio: 2.24, maxHeight: 194 }} />
        <View style={{ paddingHorizontal: 19, paddingBottom: 20, gap: 5 }}>
          <Meta story={s} inverse />
          <View style={[row, { alignItems: "flex-end", gap: 11 }]}>
            <Text
              numberOfLines={4}
              maxFontSizeMultiplier={1.25}
              style={[
                title,
                (shortNames[s.id] || s.title).length > 48
                  ? { color: white, flex: 1, fontSize: 25, lineHeight: 30 }
                  : { color: white, flex: 1, fontSize: 30, lineHeight: 33 },
              ]}
            >
              {shortNames[s.id] || s.title}
            </Text>
            <View
              style={[
                center,
                {
                  width: 36,
                  height: 36,
                  borderRadius: 19,
                  borderWidth: 1,
                  borderColor: "#ffffffbb",
                  marginBottom: 3,
                },
              ]}
            >
              <ArrowLeft size={21} strokeWidth={1.6} color={white} />
            </View>
          </View>
        </View>
      </Tap>
      <Save story={s} a={a} float />
    </View>
  );
}
export function Duo({ stories, a }: { stories: Story[]; a: Actions }) {
  return (
    <View
      style={{
        ...row,
        alignItems: "flex-start",
        marginHorizontal: 16,
        gap: 13,
      }}
    >
      {stories.map((s) => (
        <View key={s.id} style={{ flex: 1 }}>
          <Tap label={s.title} action={() => a.open(s)}>
            <Cover
              story={s}
              size="wide"
              style={{
                width: "100%",
                aspectRatio: 1.16,
                borderRadius: 18,
                marginBottom: 8,
              }}
            />
            <Meta story={s} />
            <Text
              style={[strong, { fontSize: 17, lineHeight: 23, marginTop: 3 }]}
            >
              {shortNames[s.id] || s.title}
            </Text>
          </Tap>
          <Save story={s} a={a} float />
        </View>
      ))}
    </View>
  );
}
export function Row({ s, a }: { s: Story; a: Actions }) {
  const progress = a.progress[s.id] || 0;
  return (
    <View
      style={[
        row,
        {
          marginHorizontal: 17,
          paddingVertical: 14,
          borderBottomColor: border,
          borderBottomWidth: 1,
        },
      ]}
    >
      <Tap
        label={s.title}
        action={() => a.open(s)}
        style={{ ...row, flex: 1, gap: 13 }}
      >
        <Cover
          story={s}
          size="thumb"
          style={{
            width: "30%",
            maxWidth: 126,
            aspectRatio: 1.04,
            borderRadius: 14,
          }}
        />
        <View style={{ flex: 1, gap: 4 }}>
          <Meta story={s} />
          <Text
            style={[strong, { fontSize: 16, lineHeight: 22 }]}
            numberOfLines={3}
          >
            {s.title}
          </Text>
          {progress > 0.01 && (
            <View style={[row, { gap: 3 }]}>
              {progress >= 0.97 && <Check size={14} color={wine} />}
              <Text style={[small, { color: wine }]}>
                {progress >= 0.97
                  ? "נקראה"
                  : "להמשך הקריאה • " + Math.round(progress * 100) + "%"}
              </Text>
            </View>
          )}
        </View>
      </Tap>
      <Save story={s} a={a} />
    </View>
  );
}
export function Blank({
  name,
  body,
  children,
}: {
  name: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <View
      style={[center, { paddingHorizontal: 32, paddingVertical: 46, gap: 14 }]}
    >
      <Text style={[title, { textAlign: "center", fontSize: 25 }]}>{name}</Text>
      <Text
        style={[type, { color: muted, textAlign: "center", marginBottom: 7 }]}
      >
        {body}
      </Text>
      {children}
    </View>
  );
}
