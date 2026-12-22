import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Keyboard,
  Linking,
  Platform,
  ActivityIndicator,
  BackHandler,
  AppState,
  Settings,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { FrankRuhlLibre_700Bold } from "@expo-google-fonts/frank-ruhl-libre/700Bold";
import { Heebo_400Regular } from "@expo-google-fonts/heebo/400Regular";
import { Heebo_700Bold } from "@expo-google-fonts/heebo/700Bold";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  BookOpen,
  Search,
  LayoutGrid,
  Sparkles,
  Bookmark,
  Menu,
  ChevronRight,
  ExternalLink,
} from "lucide-react-native";
import {
  Library,
  initial,
  Story,
  toggleSaved,
  site,
  articleAt,
  fetchStory,
} from "./src/model";
import {
  type,
  title,
  strong,
  small,
  row,
  spread,
  center,
  wine,
  soft,
  paper,
  ink,
  muted,
  border,
  Icon,
  Tap,
  Blank,
  Bar,
  Row,
  CTA,
  Actions,
  openURL,
  archive,
  touch,
} from "./src/ui";
import Feed from "./src/Feed";
import { Routine, Update } from "./src/Routine";
import Reader from "./src/Reader";
import { restore, refreshIndex, cachedHome, forget } from "./src/store";
import { useAdChoices } from "./src/ads";
import appConfig from "./app.json";

const KEY = "donna.library.v1";
const tabs = [
  { name: "מגזין", glyph: BookOpen },
  { name: "גילוי", glyph: LayoutGrid },
  { name: "השגרה שלי", glyph: Sparkles },
  { name: "שמורות", glyph: Bookmark },
];
const links = [
  ["יצירת קשר ותמיכה", "/contact/"],
  ["מדיניות פרטיות באפליקציה", "/donna-alxia-app-privacy/"],
  ["מדיניות הפרטיות באתר", "/מדיניות-הפרטיות/"],
  ["מדיניות המערכת", "/editorial-policy/"],
  ["גילוי נאות", "/disclosure/"],
];
const support = "Info@donnaalxia.com";
function AdChoices() {
  const choose = useAdChoices();
  return choose ? <CTA label="הגדרות פרסום" ghost action={choose} /> : null;
}
export default function App() {
  const [fonts, error] = useFonts({
    Heebo: Heebo_400Regular,
    HeeboBold: Heebo_700Bold,
    Frank: FrankRuhlLibre_700Bold,
  });
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <SafeAreaView
        // The whole app lays out right to left. Besides the picture, this tells iOS the reading
        // order: VoiceOver moves through each row from the right, as a Hebrew reader does.
        style={{ flex: 1, backgroundColor: paper, direction: "rtl" }}
      >
        {fonts || error ? (
          <Magazine />
        ) : (
          <View style={[center, { flex: 1 }]}>
            <ActivityIndicator color={wine} />
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
function Magazine() {
  const [tab, setTab] = useState(0);
  const [topic, setTopic] = useState("");
  const [query, setQuery] = useState("");
  const [focus, requestFocus] = useState(false);
  // The open article, over the ones whose links led to it. `at` is the place left in each.
  const [trail, setTrail] = useState<{ s: Story; at?: number }[]>([]);
  const article = trail[trail.length - 1]?.s;
  const [info, displayInfo] = useState(false);
  const [message, say] = useState("");
  const [lib, setLib] = useState<Library>(initial);
  const [ready, setReady] = useState(false);
  const [writable, canWrite] = useState(false);
  const [confirm, ask] = useState(false);
  const [counter, bump] = useState(0);
  const queue = useRef(Promise.resolve());
  const visited = useRef(new Map<number, Story>());
  const following = useRef<AbortController | undefined>(undefined);
  const toast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The keyboard covers the bottom of the screen, so a message is shown above it. iOS counts the
  // strip under the home indicator in the keyboard's height, Android leaves its own bar out.
  const [keyboard, setKeyboard] = useState(0);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) =>
      setKeyboard(e.endCoordinates.height),
    );
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
      setKeyboard(0),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  function notify(text: string) {
    say(text);
    clearTimeout(toast.current);
    toast.current = setTimeout(() => say(""), 2400);
  }
  useEffect(() => {
    let live = true;
    Promise.all([AsyncStorage.getItem(KEY), restore()])
      .then(([raw]) => {
        if (!live) return;
        if (raw) {
          const prior: Library = JSON.parse(raw);
          if (
            !Array.isArray(prior.saved) ||
            !Array.isArray(prior.steps?.[0]) ||
            !Array.isArray(prior.steps?.[1]) ||
            !prior.done ||
            !prior.progress
          )
            throw Error();
          setLib(prior);
        }
        canWrite(true);
      })
      .catch(() => {
        if (live) notify("לא ניתן לקרוא את הנתונים השמורים");
      })
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
      clearTimeout(toast.current);
    };
  }, []);
  useEffect(() => {
    if (!ready || !writable) return;
    const value = JSON.stringify(lib);
    queue.current = queue.current
      .then(() => AsyncStorage.setItem(KEY, value))
      .catch(() => notify("אין מספיק מקום לשמירה. כדאי לפנות מקום במכשיר."));
  }, [lib, ready, writable]);
  // New articles on the site become searchable on their own: at launch and whenever the app
  // comes back to the foreground (at most every 15 minutes), the app learns their titles.
  useEffect(() => {
    if (!ready) return;
    let controller = new AbortController();
    const sync = () => {
      controller.abort();
      controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      refreshIndex(controller.signal)
        .catch(() => {})
        .finally(() => clearTimeout(timer));
    };
    sync();
    const watcher = AppState.addEventListener("change", (s) => {
      if (s === "active") sync();
    });
    return () => {
      controller.abort();
      watcher.remove();
    };
  }, [ready]);
  const update: Update = (fn) => setLib(fn);
  function read(s?: Story) {
    following.current?.abort();
    setTrail(s ? [{ s }] : []);
  }
  function back() {
    following.current?.abort();
    setTrail((t) => t.slice(0, -1));
  }
  async function follow(url: string, from: number) {
    const id = articleAt(url);
    if (!id) return openURL(url, notify);
    following.current?.abort();
    const request = new AbortController();
    following.current = request;
    let next =
      visited.current.get(id) ??
      [...(cachedHome() ?? []), ...archive, ...lib.saved].find((s) => s.id === id);
    if (!next) {
      const slow = setTimeout(() => notify("פותחים את הכתבה…"), 350);
      let late = false;
      const expiry = setTimeout(() => {
        late = true;
        request.abort();
      }, 12000);
      try {
        next = await fetchStory(id, request.signal);
      } catch {
        // The reader went on to something else, or there is no connection.
        if (late || !request.signal.aborted)
          notify("לא הצלחנו לפתוח את הכתבה. כדאי לבדוק את החיבור לרשת.");
        return;
      } finally {
        clearTimeout(slow);
        clearTimeout(expiry);
      }
      if (request.signal.aborted) return;
      if (!next) return openURL(url, notify);
      visited.current.set(id, next);
      say("");
    }
    const story = next;
    setTrail((t) => {
      // A link back to an article already on the trail returns to it instead of piling up.
      const known = t.findIndex((x) => x.s.id === story.id);
      if (known >= 0) return t.slice(0, known + 1);
      return [...t.slice(0, -1), { ...t[t.length - 1], at: from }, { s: story }];
    });
  }
  function nav(n: number, t = "", search = false) {
    Keyboard.dismiss();
    say("");
    displayInfo(false);
    read(undefined);
    ask(false);
    setTopic(t);
    setQuery("");
    setTab(n);
    requestFocus(search);
    bump((c) => c + 1);
  }
  function pulse() {
    if (Platform.OS === "ios") Haptics.selectionAsync().catch(() => {});
  }
  useEffect(() => {
    if (Platform.OS === "web") return;
    let live = true;
    function handleLink(url: string | null | undefined) {
      if (!live || !url) return;
      const screen = /^donnaalxia:\/\/(magazine|discover|routine|saved)\/?$/.exec(url);
      if (screen) nav(["magazine", "discover", "routine", "saved"].indexOf(screen[1]));
      const match = /^donnaalxia:\/\/article\/(\d+)\/?$/.exec(url);
      if (match) {
        const story = archive.find((item) => item.id === Number(match[1]));
        if (story) { nav(0); read(story); }
      }
    }
    const subscription = Linking.addEventListener("url", event => handleLink(event.url));
    Linking.getInitialURL().then(handleLink).catch(() => {});
    // A simulator launched with `-DonnaLink donnaalxia://...` opens that screen directly. Only a
    // developer launching the app can set it; the release screenshots use it so no system
    // "Open in ...?" prompt stands in front of the screen.
    if (Platform.OS === "ios") {
      const launchLink = Settings.get("DonnaLink");
      if (typeof launchLink === "string") handleLink(launchLink);
    }
    return () => { live = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (article) return false; // Reader handles progress before closing.
      if (confirm) ask(false);
      else if (info) displayInfo(false);
      else if (query || topic) nav(1);
      else if (tab !== 0) nav(0);
      else return false;
      return true;
    });
    return () => back.remove();
  }, [article, confirm, info, query, topic, tab]);
  const a: Actions = {
    open: (s) => {
      Keyboard.dismiss();
      read(s);
    },
    has: (id) => lib.saved.some((s) => s.id === id),
    progress: lib.progress,
    save: (s) => {
      pulse();
      const saved = lib.saved.some((item) => item.id === s.id);
      update((l) => toggleSaved(l, s));
      notify(saved ? "הכתבה הוסרה מהשמורות" : "הכתבה נשמרה לקריאה ללא רשת");
    },
  };
  if (!ready) return <ActivityIndicator color={wine} style={{ flex: 1 }} />;
  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        maxWidth: 570,
        alignSelf: "center",
        direction: "rtl",
        backgroundColor: paper,
      }}
    >
      <View
        style={{ flex: 1, display: article || info ? "none" : "flex" }}
        accessibilityElementsHidden={!!article || info}
        importantForAccessibility={article || info ? "no-hide-descendants" : "auto"}
      >
        <View
          style={[
            spread,
            { paddingHorizontal: 9, paddingTop: 6, minHeight: 63 },
          ]}
        >
          <Icon
            name={Search}
            label="חיפוש"
            action={() => nav(1, "", true)}
            size={24}
          />
          {tab === 0 ? (
            <Text
              accessibilityRole="header"
              accessibilityLabel="דונה אלקסיה"
              maxFontSizeMultiplier={1.14}
              style={{
                fontFamily: "Frank",
                fontSize: 32,
                letterSpacing: -0.75,
                color: ink,
                lineHeight: 41,
                textAlign: "center",
                paddingTop: 3,
              }}
            >
              Donna Alxia
            </Text>
          ) : (
            <Text accessibilityRole="header" style={[title, { fontSize: 28 }]}>
              {tabs[tab].name}
            </Text>
          )}
          <Icon
            name={Menu}
            label="מידע והגדרות"
            action={() => {
              Keyboard.dismiss();
              displayInfo(true);
            }}
            size={24}
          />
        </View>
        {!writable && (
          <Text style={[small, { padding: 12, color: wine }]}>
            השמירה במכשיר לא זמינה כעת.
          </Text>
        )}
        {tab < 2 ? (
          <Feed
            key={counter}
            home={!tab}
            focus={focus}
            topic={topic}
            setTopic={setTopic}
            query={query}
            setQuery={setQuery}
            a={a}
            saved={lib.saved}
            discover={(t) => nav(1, t)}
          />
        ) : tab === 2 ? (
          <Routine lib={lib} update={update} a={a} notify={notify} />
        ) : (
          <ScrollView
            contentContainerStyle={{ paddingBottom: 28 }}
            showsVerticalScrollIndicator={false}
          >
            {lib.saved.length ? (
              <>
                <Text
                  style={[
                    small,
                    { marginHorizontal: 19, marginTop: 10, marginBottom: 9 },
                  ]}
                >
                  טקסט הכתבות זמין גם ללא חיבור לרשת.
                </Text>
                {lib.saved.map((s) => (
                  <Row key={s.id} s={s} a={a} />
                ))}
              </>
            ) : (
              <Blank
                name="כאן יישמרו הכתבות שלך"
                body="לחצי על סימן הסימנייה ליד כתבה כדי לקרוא אותה בהמשך, גם בלי חיבור לרשת."
              >
                <CTA label="למגזין" action={() => nav(0)} icon={BookOpen} />
              </Blank>
            )}
          </ScrollView>
        )}
        <View
          style={[
            row,
            {
              minHeight: 66,
              paddingTop: 7,
              paddingBottom: 5,
              borderTopColor: border,
              borderTopWidth: 1,
              backgroundColor: paper,
            },
          ]}
        >
          {tabs.map(({ name, glyph: Glyph }, i) => {
            const color = i === tab ? wine : muted;
            return (
              <Tap
                key={i}
                label={name}
                selected={tab === i}
                action={() => nav(i)}
                style={{ flex: 1, ...center, gap: 3, minHeight: 51 }}
              >
                <Glyph
                  color={color}
                  size={23}
                  strokeWidth={tab === i ? 2.15 : 1.65}
                  fill={tab === i ? soft : "none"}
                />
                <Text
                  maxFontSizeMultiplier={1.4}
                  style={[
                    tab === i ? strong : type,
                    {
                      fontSize: 12,
                      lineHeight: 18,
                      color,
                      textAlign: "center",
                    },
                  ]}
                >
                  {name}
                </Text>
              </Tap>
            );
          })}
        </View>
      </View>
      {article && (
        <Reader
          key={article.id}
          s={article}
          at={trail[trail.length - 1].at}
          a={a}
          onLink={follow}
          lib={lib}
          update={update}
          close={back}
          notify={notify}
        />
      )}
      {info && (
        <View style={{ flex: 1 }}>
          <View style={[spread, { padding: 9 }]}>
            <Icon
              name={ChevronRight}
              label="חזרה"
              action={() => {
                displayInfo(false);
                ask(false);
              }}
            />
            <Text style={[title, { fontSize: 24 }]}>מידע והגדרות</Text>
            <View style={{ width: touch(44) }} />
          </View>
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: 22,
              paddingBottom: 45,
              gap: 13,
            }}
          >
            <Text style={[title, { marginTop: 15 }]}>דונה אלקסיה</Text>
            <Text style={type}>
              מגזין יופי וטיפוח בעברית. כאן תוכלי לשמור מדריכים ולבנות לעצמך
              שגרת בוקר וערב.
            </Text>
            <Text style={strong}>פרטיות באפליקציה</Text>
            <Text style={type}>
              השגרה, הסימונים, גודל הכתב והכתבות ששמרת נשמרים במכשיר. אין צורך
              בהרשמה.
            </Text>
            <Text style={type}>
              הקריאה באפליקציה בחינם, והיא מציגה פרסומות של Google. הפרסומות
              אינן מותאמות אישית. כדי להציג ולמדוד אותן Google מקבלת פרטים
              טכניים כמו כתובת רשת, סוג המכשיר ופעולות על הפרסומת. השגרה
              והכתבות ששמרת אינן נמסרות לה.
            </Text>
            <Text style={type}>
              מילות החיפוש נשארות במכשיר. כדי להציג תוצאות ועדכונים, האפליקציה
              מבקשת מהאתר כתבות לפי מספריהן ותמונות לפי כתובתן, וכן את כותרות
              הכתבות החדשות כדי שיופיעו בחיפוש. השרת עשוי לתעד
              כתובת רשת ופרטי בקשה. כתבות מקושרות נפתחות באפליקציה. קישורים
              אחרים נפתחים בדפדפן וכפופים למדיניות של האתר שאליו הם מובילים.
            </Text>
            <Text style={type}>
              כדי להסיר כתבה, לחצי שוב על הסימנייה. איפוס הנתונים למטה מוחק את
              הכתבות ששמרת, את מקומות הקריאה, את גודל הכתב, את השגרות והסימונים,
              וגם את עמוד הבית ואת כותרות הכתבות שנשמרו מהאתר. תמונות במטמון
              ונתונים של רכיב הפרסומות של Google אינם נמחקים. לפניות בנושאי
              פרטיות אפשר לכתוב ל־{support}.
            </Text>
            <AdChoices />
            <Tap
              label={`ראית פרסומת שלא מתאימה? אפשר לדווח לנו בדוא״ל ${support}`}
              action={() =>
                Linking.openURL(`mailto:${support}`).catch(() =>
                  notify("לא ניתן לפתוח את הקישור כרגע"),
                )
              }
              style={{
                justifyContent: "center",
                minHeight: 48,
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderBottomColor: border,
              }}
            >
              <Text style={type}>ראית פרסומת שלא מתאימה? אפשר לדווח לנו</Text>
              <Text style={[strong, { color: wine }]}>{support}</Text>
            </Tap>
            {links.map(([label, path]) => (
              <Tap
                key={path}
                label={label}
                action={() => openURL(site + encodeURI(path), notify)}
                style={{
                  ...spread,
                  minHeight: 48,
                  borderBottomWidth: 1,
                  borderBottomColor: border,
                }}
              >
                <Text style={[strong, { color: wine }]}>{label}</Text>
                <ExternalLink size={18} color={wine} />
              </Tap>
            ))}
            {confirm ? (
              <View style={{ gap: 12 }}>
                <Text style={type}>
                  למחוק את כל השמירות, השגרות והסימונים מהמכשיר? לא ניתן לשחזר
                  אותם.
                </Text>
                <CTA
                  label="מחיקה ואיפוס"
                  action={() => {
                    canWrite(true);
                    setLib(initial());
                    forget();
                    ask(false);
                    nav(0);
                    notify("הנתונים אופסו");
                  }}
                />
                <CTA label="ביטול" ghost action={() => ask(false)} />
              </View>
            ) : (
              <CTA
                label="איפוס הנתונים האישיים"
                ghost
                action={() => ask(true)}
              />
            )}
            <Text style={[small, { textAlign: "center" }]}>
              Donna Alxia · {appConfig.expo.version}
            </Text>
          </ScrollView>
        </View>
      )}
      {!!message && (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            bottom: keyboard
              ? keyboard - (Platform.OS === "ios" ? insets.bottom : 0) + 8
              : article
                ? 30
                : 80,
            maxWidth: "92%",
            alignSelf: "center",
            paddingHorizontal: 22,
            paddingVertical: 12,
            borderRadius: 24,
            backgroundColor: ink,
          }}
        >
          <Text
            style={[type, { fontSize: 14, color: paper, textAlign: "center" }]}
          >
            {message}
          </Text>
        </View>
      )}
    </View>
  );
}

