import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type {
  WorkoutSession, BodyEntry, NutritionEntry, CheckIn, ChatMessage, DayKey, ExerciseLog
} from '../types'
import { WORKOUTS } from '../data/program'
import { cleanLegacyProfile } from './privacy'
import { NUTRITION_TARGETS } from '../data/nutrition'
import { todayISO, programWeek, weekStartISO } from '../lib/dates'

interface AppState {
  // auth-ready: userId is set once a backend session exists; null => local demo mode
  userId: string | null
  demoMode: boolean

  sessions: WorkoutSession[]
  body: BodyEntry[]
  legacyBodyArchive: BodyEntry[]
  weightGoalKg?: number
  stepGoal?: number
  setGoals: (weightGoalKg?: number, stepGoal?: number) => void
  nutrition: NutritionEntry[]
  checkins: CheckIn[]
  chat: ChatMessage[]

  // actions
  startOrGetSession: (day: DayKey, dateISO: string) => WorkoutSession
  saveSession: (session: WorkoutSession) => void
  logBody: (entry: BodyEntry) => void
  logNutrition: (entry: Partial<NutritionEntry> & { dateISO: string }) => void
  addNutritionMeal: (dateISO: string, kcal: number, proteinG: number) => void
  addWater: (dateISO: string, ml: number) => void
  setSteps: (dateISO: string, steps: number) => void
  saveCheckin: (c: CheckIn) => void
  addChat: (m: ChatMessage) => void
  clearChat: () => void
  resetDemo: () => void
}

const DEMO = {
  sessions: [] as WorkoutSession[],
  body: [] as BodyEntry[],
  legacyBodyArchive: [] as BodyEntry[],
  nutrition: [] as NutritionEntry[],
  checkins: [] as CheckIn[],
  chat: [] as ChatMessage[]
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      userId: null,
      demoMode: true,
      ...DEMO,
      setGoals: (weightGoalKg, stepGoal) => set({ weightGoalKg, stepGoal }),

      startOrGetSession: (day, dateISO) => {
        const existing = get().sessions.find(s => s.dateISO === dateISO && s.day === day && !s.id.startsWith('seed-'))
        if (existing) return existing
        const tpl = WORKOUTS[day]
        const session: WorkoutSession = {
          id: `${dateISO}-${day}-${Date.now()}`,
          day, title: tpl.title, dateISO,
          week: programWeek(dateISO),
          startedAt: new Date().toISOString(),
          exercises: tpl.blocks.map(b => ({
            exerciseId: b.exerciseId,
            sets: Array.from({ length: b.plan.sets }, () => ({ weight: 0, reps: 0, done: false }))
          })),
          completedPct: 0
        }
        set(s => ({ sessions: [...s.sessions, session] }))
        return session
      },

      saveSession: (session) => set(s => ({
        sessions: s.sessions.some(x => x.id === session.id)
          ? s.sessions.map(x => (x.id === session.id ? session : x))
          : [...s.sessions, session]
      })),

      logBody: (entry) => set(s => ({
        body: [...s.body.filter(b => b.dateISO !== entry.dateISO), entry].sort((a, b) => a.dateISO.localeCompare(b.dateISO))
      })),

      logNutrition: (entry) => set(s => {
        const cur = s.nutrition.find(n => n.dateISO === entry.dateISO) ||
          { dateISO: entry.dateISO, kcal: 0, proteinG: 0, waterMl: 0 }
        const merged = { ...cur, ...entry }
        return { nutrition: [...s.nutrition.filter(n => n.dateISO !== entry.dateISO), merged].sort((a, b) => a.dateISO.localeCompare(b.dateISO)) }
      }),

      addNutritionMeal: (dateISO, kcal, proteinG) => {
        const cur = get().nutrition.find(n => n.dateISO === dateISO) || { dateISO, kcal: 0, proteinG: 0, waterMl: 0 }
        get().logNutrition({ dateISO, kcal: cur.kcal + kcal, proteinG: cur.proteinG + proteinG })
      },

      addWater: (dateISO, ml) => {
        const cur = get().nutrition.find(n => n.dateISO === dateISO) || { dateISO, kcal: 0, proteinG: 0, waterMl: 0 }
        get().logNutrition({ dateISO, waterMl: Math.max(0, cur.waterMl + ml) })
      },

      setSteps: (dateISO, steps) => get().logNutrition({ dateISO, steps: Math.max(0, steps) }),

      saveCheckin: (c) => set(s => ({
        checkins: [...s.checkins.filter(x => x.weekISO !== c.weekISO), c].sort((a, b) => a.weekISO.localeCompare(b.weekISO))
      })),

      addChat: (m) => set(s => ({ chat: [...s.chat, m] })),
      clearChat: () => set({ chat: [] }),
      resetDemo: () => set({ ...DEMO, weightGoalKg: undefined, stepGoal: undefined })
    }),
    {
      name: 'fitcoach-surya-v1',
      version: 1,
      migrate: (stored, previousVersion) => previousVersion === 0 ? cleanLegacyProfile(stored as AppState) : stored as AppState,
      storage: createJSONStorage(() => localStorage)
    }
  )
)

// ---- Derived selectors ----
export function nutritionFor(dateISO: string, list: NutritionEntry[]): NutritionEntry {
  return list.find(n => n.dateISO === dateISO) || { dateISO, kcal: 0, proteinG: 0, waterMl: 0 }
}

export function weeklyWeightAvg(body: BodyEntry[], refISO = todayISO()): number | undefined {
  const wk = weekStartISO(refISO)
  const inWeek = body.filter(b => b.weightKg != null && weekStartISO(b.dateISO) === wk)
  if (inWeek.length === 0) {
    const withW = body.filter(b => b.weightKg != null)
    return withW.length ? withW[withW.length - 1].weightKg : undefined
  }
  return +(inWeek.reduce((a, b) => a + (b.weightKg || 0), 0) / inWeek.length).toFixed(1)
}

export { NUTRITION_TARGETS }

export function currentBodyWeightKg(body: BodyEntry[]): number | undefined {
  return [...body].reverse().find(b => b.weightKg != null)?.weightKg
}
