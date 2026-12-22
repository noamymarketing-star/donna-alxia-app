import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  AppState,
  Keyboard,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Sun,
  Moon,
  Check,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Pencil,
  BookOpen,
  X,
} from "lucide-react-native";
import {
  Bar,
  Blank,
  CTA,
  Icon,
  Tap,
  type,
  title,
  strong,
  small,
  field,
  useFormAboveKeyboard,
  keyboardRoom,
  row,
  spread,
  center,
  ink,
  wine,
  surface,
  onWine,
  palette,
  soft,
  muted,
  border,
  Actions,
  touch,
  motionless,
} from "./ui";
import {
  Library,
  localDay,
  mark,
  Part,
  partNames,
  Step,
  withSteps,
} from "./model";
export type Update = (fn: (lib: Library) => Library) => void;
export function nextStep(label: string, source?: number): Step {
  return {
    id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
    label,
    source,
  };
}
export function Routine({
  lib,
  update,
  a,
  notify,
}: {
  lib: Library;
  update: Update;
  a: Actions;
  notify: (t: string) => void;
}) {
  const [date, setDate] = useState(new Date());
  const [part, setPart] = useState<Part>(date.getHours() >= 17 ? 1 : 0);
  const [editing, edit] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState<Step>();
  const [pending, ask] = useState("");
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const showForm = useFormAboveKeyboard(scroll, input);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const refresh = () => setDate(new Date());
    const timer = setInterval(refresh, 30000);
    const watcher = AppState.addEventListener("change", refresh);
    return () => {
      clearInterval(timer);
      watcher.remove();
    };
  }, []);
  const key = localDay(date);
  const steps = lib.steps[part],
    done = lib.done[key] || [],
    hits = steps.filter((s) => done.includes(s.id)).length;
  const ratio = steps.length ? hits / steps.length : 0;
  const reset = () => {
    setTarget(undefined);
    setName("");
    ask("");
    Keyboard.dismiss();
  };
  const replace = (list: Step[]) => update((l) => withSteps(l, part, list));
  function swap(i: number, delta: number) {
    const list = [...steps];
    [list[i], list[i + delta]] = [list[i + delta], list[i]];
    replace(list);
  }
  function commit() {
    const label = name.trim();
    if (!label) {
      notify("כתבי שם לשלב");
      return;
    }
    if (target) {
      replace(steps.map((x) => (x.id === target.id ? { ...x, label } : x)));
      notify("השלב עודכן");
    } else {
      replace([...steps, nextStep(label)]);
      notify("השלב נוסף לשגרת ה" + partNames[part]);
    }
    reset();
  }
  return (
    <KeyboardAvoidingView
      behavior={keyboardRoom}
      // The keyboard's position is measured from the top of the screen, this view's from below
      // the status bar.
      keyboardVerticalOffset={insets.top}
      style={{ flex: 1 }}
    >
      <ScrollView
        ref={scroll}
        onLayout={showForm}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 42 }}
      >
        <View style={{ paddingHorizontal: 19 }}>
          <Text style={[small, { marginTop: 12 }]}>
            {date.toLocaleDateString("he-IL", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </Text>
          <View
            style={[
              row,
              {
                gap: 6,
                backgroundColor: palette.segBg,
                padding: 4,
                borderRadius: 17,
                marginTop: 14,
              },
            ]}
          >
            {partNames.map((label, i) => {
              const Sym = i === 0 ? Sun : Moon;
              return (
                <Tap
                  key={label}
                  label={label}
                  selected={part === i}
                  action={() => {
                    setPart(i as Part);
                    reset();
                    edit(false);
                  }}
                  style={{
                    ...row,
                    justifyContent: "center",
                    flex: 1,
                    minHeight: touch(45),
                    gap: 7,
                    borderRadius: 14,
                    backgroundColor: part === i ? surface : "transparent",
                  }}
                >
                  <Sym color={part === i ? wine : muted} size={19} />
                  <Text style={[strong, { color: part === i ? wine : muted }]}>
                    {label}
                  </Text>
                </Tap>
              );
            })}
          </View>
          <View
            style={{
              marginTop: 20,
              borderRadius: 22,
              backgroundColor: part === 0 ? palette.morning : palette.evening,
              padding: 20,
              gap: 13,
            }}
          >
            <View style={[spread, { flexWrap: "wrap", columnGap: 12 }]}>
              <Text
                accessibilityRole="header"
                style={[title, { fontSize: 24, flexShrink: 1 }]}
              >
                {ratio === 1
                  ? "סיימת את כל השלבים"
                  : "שגרת ה" + partNames[part]}
              </Text>
              <Text style={[strong, { color: wine }]}>
                {hits} מתוך {steps.length}
              </Text>
            </View>
            <View
              style={{
                height: 7,
                backgroundColor: palette.track,
                borderRadius: 5,
                alignItems: "flex-start",
              }}
            >
              <View
                style={{
                  height: 7,
                  width: (ratio * 100 + "%") as `${number}%`,
                  backgroundColor: wine,
                  borderRadius: 5,
                }}
              />
            </View>
            <View style={spread}>
              {Array.from({ length: 7 }, (_, n) => {
                const d = new Date(date);
                d.setDate(date.getDate() - 6 + n);
                const completed = steps.filter((s) =>
                  (lib.done[localDay(d)] || []).includes(s.id),
                ).length;
                const full = completed > 0 && completed === steps.length;
                return (
                  <View
                    key={n}
                    accessible
                    accessibilityLabel={
                      d.toLocaleDateString("he-IL") +
                      ", בוצעו " +
                      completed +
                      " מתוך " +
                      steps.length
                    }
                    style={[center, { gap: 5 }]}
                  >
                    <Text maxFontSizeMultiplier={1.3} style={[small, { color: ink }]}>
                      {"אבגדהוש"[d.getDay()]}
                    </Text>
                    <View
                      style={[
                        center,
                        {
                          width: 29,
                          height: 29,
                          borderRadius: 16,
                          borderWidth: n === 6 ? 1.5 : 0,
                          borderColor: wine,
                          backgroundColor: full
                            ? wine
                            : completed
                              ? palette.dayPartial
                              : palette.dayEmpty,
                        },
                      ]}
                    >
                      {full ? (
                        <Check size={16} color={onWine} />
                      ) : (
                        <Text maxFontSizeMultiplier={1.3} style={[small, { color: ink }]}>
                          {d.getDate()}
                        </Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
        <Bar
          name="השלבים שלי"
          link={editing ? "סיום" : "עריכה"}
          action={() => {
            reset();
            edit(!editing);
          }}
        />
        <View style={{ marginHorizontal: 19 }}>
          {steps.length === 0 && (
            <Text style={[type, { paddingBottom: 14 }]}>
              אפשר להוסיף שלב ראשון בשדה למטה.
            </Text>
          )}
          {steps.map((s, i) => {
            const checked = done.includes(s.id),
              source = lib.saved.find((item) => item.id === s.source);
            return (
              <View
                key={s.id}
                style={{
                  borderBottomColor: border,
                  borderBottomWidth: 1,
                  paddingVertical: 7,
                }}
              >
                {!editing ? (
                  <View style={row}>
                    <PressableStep
                      label={s.label}
                      checked={checked}
                      toggle={() =>
                        update((l) => mark(l, localDay(new Date()), s.id))
                      }
                    />
                    {source && (
                      <Icon
                        name={BookOpen}
                        label="פתיחת המדריך"
                        action={() => a.open(source)}
                      />
                    )}
                  </View>
                ) : (
                  <>
                    <View style={spread}>
                      <Text style={[strong, { flex: 1 }]}>{s.label}</Text>
                      <Icon
                        name={Pencil}
                        size={18}
                        label={"עריכת " + s.label}
                        action={() => {
                          ask("");
                          setTarget(s);
                          setName(s.label);
                          input.current?.focus();
                          scroll.current?.scrollToEnd({ animated: !motionless() });
                        }}
                      />
                      <Icon
                        name={Trash2}
                        size={18}
                        color={wine}
                        label={"מחיקת " + s.label}
                        action={() => ask(s.id)}
                      />
                    </View>
                    {pending === s.id ? (
                      <View style={[row, { gap: 10 }]}>
                        <CTA
                          label="אישור מחיקה"
                          action={() => {
                            replace(steps.filter((v) => v.id !== s.id));
                            reset();
                          }}
                        />
                        <CTA ghost label="ביטול" action={() => ask("")} />
                      </View>
                    ) : (
                      <View style={row}>
                        {i > 0 && (
                          <Icon
                            name={ArrowUp}
                            size={19}
                            label="הזזה למעלה"
                            action={() => swap(i, -1)}
                          />
                        )}
                        {i < steps.length - 1 && (
                          <Icon
                            name={ArrowDown}
                            size={19}
                            label="הזזה למטה"
                            action={() => swap(i, 1)}
                          />
                        )}
                      </View>
                    )}
                  </>
                )}
              </View>
            );
          })}
          <Text style={[strong, { marginTop: 24, marginBottom: 9 }]}>
            {target ? "עריכת שלב" : "הוספת שלב משלך"}
          </Text>
          <View style={[row, { gap: 8 }]}>
            <TextInput
              ref={input}
              accessibilityLabel="שם השלב"
              placeholder="למשל, מריחת קרם ידיים"
              placeholderTextColor={muted}
              maxLength={80}
              style={[field, { flex: 1 }]}
              value={name}
              onChangeText={setName}
              returnKeyType="done"
              onSubmitEditing={commit}
            />
            <Icon
              name={target ? Check : Plus}
              label={target ? "שמירת שינויים" : "הוספת שלב"}
              action={commit}
              color={onWine}
              style={{
                width: 48,
                height: 48,
                borderRadius: 15,
                backgroundColor: wine,
              }}
            />
            {!!target && <Icon name={X} label="ביטול עריכה" action={reset} />}
          </View>
          <Text style={[small, { marginTop: 15 }]}>
            הסימונים מתחדשים בכל יום. אפשר להתאים את הרשימה לבוקר ולערב בנפרד.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function PressableStep({
  label,
  checked,
  toggle,
}: {
  label: string;
  checked: boolean;
  toggle: () => void;
}) {
  return (
    <Tap
      label={label}
      value={checked ? "בוצע" : "לא בוצע"}
      action={toggle}
      style={{ ...row, minHeight: touch(47), flex: 1, gap: 13 }}
    >
      <View
        style={[
          center,
          {
            width: 27,
            height: 27,
            borderRadius: 15,
            borderWidth: 1.5,
            borderColor: checked ? wine : palette.ring,
            backgroundColor: checked ? wine : surface,
          },
        ]}
      >
        {checked && <Check size={17} strokeWidth={2.5} color={onWine} />}
      </View>
      <Text
        style={[
          type,
          {
            flex: 1,
            fontSize: 18,
            color: checked ? muted : ink,
            textDecorationLine: checked ? "line-through" : "none",
          },
        ]}
      >
        {label}
      </Text>
    </Tap>
  );
}
