import type { BodyEntry, WorkoutSession } from '../types'

interface SavedData {
  body?: BodyEntry[]
  sessions?: WorkoutSession[]
  legacyBodyArchive?: BodyEntry[]
}

// Recognise rows shipped by the old demo using labels and fields,
// not the measurements. Retain these rows locally without displaying them,
// in case someone edited a demo row in place. Never discard attached photos.
function isBundledBodyRow(entry: BodyEntry): boolean {
  const earliest = /^[A-Za-z]+ \d{4} body-scan baseline$/.test(entry.note ?? '')
  const initial = entry.note === 'Program start'
  if (!earliest && !initial) return false
  const fields = ['dateISO', 'note', 'weightKg', 'waistCm']
  if (earliest) fields.push('bodyFatPct', 'skeletalMuscleKg', 'leanMassKg')
  return Object.keys(entry).length === fields.length && fields.every(k => Object.prototype.hasOwnProperty.call(entry, k))
}

export function cleanLegacyProfile<T extends SavedData>(state: T): T {
  const body = state.body ?? []
  return {
    ...state,
    body: body.filter(e => !isBundledBodyRow(e)),
    legacyBodyArchive: [...(state.legacyBodyArchive ?? []), ...body.filter(isBundledBodyRow)],
    sessions: (state.sessions ?? []).filter(s => !s.id.startsWith('seed-'))
  }
}

export function weightGoalProgress(start?: number, now?: number, goal?: number): number | undefined {
  if (start == null || now == null || goal == null || start === goal) return
  return Math.min(100, Math.max(0, ((now - start) / (goal - start)) * 100))
}
