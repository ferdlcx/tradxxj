import type {
  GoalPocket,
  GoalPocketEntry,
  HabitDefinition,
  HabitIconKey,
  HabitSession,
  PersonalVaultState,
  PocketIconKey,
} from "./types";

export const VAULT_EXCHANGE_SENTINEL = "__vault_state__";

export function createDefaultHabits(): HabitDefinition[] {
  const now = new Date().toISOString();
  return [
    {
      id: "habit-guitar-30",
      name: "Main Gitar",
      icon: "guitar",
      targetMinutes: 30,
      reminderEnabled: true,
      reminderTime: "19:00",
      color: "#0F766E",
      createdAt: now,
    },
    {
      id: "habit-drum-30",
      name: "Main Drum",
      icon: "drum",
      targetMinutes: 30,
      reminderEnabled: true,
      reminderTime: "20:00",
      color: "#D97706",
      createdAt: now,
    },
  ];
}

export function createDefaultVaultState(): PersonalVaultState {
  return {
    pockets: [],
    activePocketId: null,
    habits: createDefaultHabits(),
    habitSessions: [],
  };
}

const VALID_POCKET_ICONS = new Set<PocketIconKey>([
  "cpu",
  "music",
  "wallet",
  "laptop",
  "sparkles",
  "shield",
]);

const VALID_HABIT_ICONS = new Set<HabitIconKey>([
  "guitar",
  "drum",
  "music",
  "dumbbell",
  "book",
  "sparkles",
]);

export function parseVaultState(rawJson: string | null | undefined): PersonalVaultState {
  if (!rawJson) {
    return createDefaultVaultState();
  }
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") {
      return createDefaultVaultState();
    }

    const pockets: GoalPocket[] = Array.isArray(parsed.pockets)
      ? parsed.pockets
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
          .map((p, idx) => {
            const entries: GoalPocketEntry[] = Array.isArray(p.entries)
              ? p.entries
                  .filter(
                    (e): e is Record<string, unknown> =>
                      Boolean(e && typeof e === "object")
                  )
                  .slice(0, 120)
                  .map((e, eIdx) => ({
                    id: String(e.id ?? `pe-${idx}-${eIdx}`),
                    amountUsd: Number(e.amountUsd) || 0,
                    note: String(e.note ?? ""),
                    createdAt: String(e.createdAt ?? new Date().toISOString()),
                  }))
              : [];

            const rawIcon = String(p.icon ?? "cpu") as PocketIconKey;
            return {
              id: String(p.id ?? `pocket-${idx}`),
              name: String(p.name ?? "Kantong Target").slice(0, 60),
              targetUsd: Math.max(1, Number(p.targetUsd) || 100),
              savedUsd: Math.max(0, Number(p.savedUsd) || 0),
              targetDays:
                p.targetDays !== null &&
                p.targetDays !== undefined &&
                Number(p.targetDays) > 0
                  ? Math.round(Number(p.targetDays))
                  : null,
              icon: VALID_POCKET_ICONS.has(rawIcon) ? rawIcon : "cpu",
              color: String(p.color ?? "#0F766E"),
              notes: p.notes ? String(p.notes).slice(0, 160) : null,
              entries,
              createdAt: String(p.createdAt ?? new Date().toISOString()),
              updatedAt: String(p.updatedAt ?? new Date().toISOString()),
            };
          })
      : [];

    const habitsRaw = Array.isArray(parsed.habits) ? parsed.habits : null;
    const habits: HabitDefinition[] =
      habitsRaw && habitsRaw.length > 0
        ? habitsRaw
            .filter(
              (h): h is Record<string, unknown> => Boolean(h && typeof h === "object")
            )
            .map((h, idx) => {
              const rawIcon = String(h.icon ?? "music") as HabitIconKey;
              const rawTime = String(h.reminderTime ?? "19:00");
              const validTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : "19:00";
              return {
                id: String(h.id ?? `habit-${idx}`),
                name: String(h.name ?? "Rutinitas").slice(0, 48),
                icon: VALID_HABIT_ICONS.has(rawIcon) ? rawIcon : "music",
                targetMinutes: Math.max(1, Math.min(480, Number(h.targetMinutes) || 30)),
                reminderEnabled:
                  h.reminderEnabled !== undefined ? Boolean(h.reminderEnabled) : true,
                reminderTime: validTime,
                color: String(h.color ?? "#0F766E"),
                createdAt: String(h.createdAt ?? new Date().toISOString()),
              };
            })
        : createDefaultHabits();

    const habitSessions: HabitSession[] = Array.isArray(parsed.habitSessions)
      ? parsed.habitSessions
          .filter(
            (s): s is Record<string, unknown> => Boolean(s && typeof s === "object")
          )
          .slice(0, 2000)
          .map((s, idx) => ({
            id: String(s.id ?? `hs-${idx}`),
            habitId: String(s.habitId ?? ""),
            dateKey: String(s.dateKey ?? ""),
            durationSeconds: Math.max(1, Math.round(Number(s.durationSeconds) || 0)),
            startedAt: String(s.startedAt ?? new Date().toISOString()),
            endedAt: String(s.endedAt ?? new Date().toISOString()),
            note: s.note ? String(s.note).slice(0, 120) : null,
          }))
          .filter((s) => Boolean(s.habitId && /^\d{4}-\d{2}-\d{2}$/.test(s.dateKey)))
      : [];

    const rawActiveId = parsed.activePocketId ? String(parsed.activePocketId) : null;
    const activePocketId =
      rawActiveId && pockets.some((p) => p.id === rawActiveId)
        ? rawActiveId
        : pockets[0]?.id ?? null;

    return {
      pockets,
      activePocketId,
      habits,
      habitSessions,
    };
  } catch {
    return createDefaultVaultState();
  }
}

export function serializeVaultState(state: PersonalVaultState): string {
  const normalized = parseVaultState(JSON.stringify(state));
  return JSON.stringify(normalized);
}

export function toLocalDateKey(dt: Date = new Date()): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes consecutive daily streak up to today (or yesterday if today isn't completed yet)
 * for a given habit based on total durationSeconds >= targetMinutes * 60.
 */
export function computeHabitStreak(
  habit: HabitDefinition,
  sessions: HabitSession[],
  todayDate: Date = new Date()
): number {
  const targetSec = habit.targetMinutes * 60;
  const secByDate = new Map<string, number>();
  for (const s of sessions) {
    if (s.habitId !== habit.id) continue;
    secByDate.set(s.dateKey, (secByDate.get(s.dateKey) ?? 0) + s.durationSeconds);
  }

  let streak = 0;
  const cursor = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate()
  );

  const todayKey = toLocalDateKey(cursor);
  if ((secByDate.get(todayKey) ?? 0) >= targetSec) {
    streak += 1;
  }

  // Walk backwards from yesterday
  cursor.setDate(cursor.getDate() - 1);
  for (let i = 0; i < 366; i++) {
    const k = toLocalDateKey(cursor);
    if ((secByDate.get(k) ?? 0) >= targetSec) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

export function getWallClockMs(): number {
  return new Date().getTime();
}

export function makeVaultId(prefix: string): string {
  const ts = new Date().getTime().toString(36);
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 6)
      : ts.slice(-4);
  return `${prefix}-${ts}-${rand}`;
}

