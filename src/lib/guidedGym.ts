import { getExercise } from '../data/exercises'
import type { ExerciseLog, WorkoutBlock, WorkoutSession, WorkoutTemplate } from '../types'

export type SessionLength = 'full' | '30' | '20'

const priority: Record<WorkoutTemplate['day'], string[]> = {
  thu: ['barbell_bench', 'lat_pulldown', 'db_shoulder_press', 'seated_cable_row'],
  fri: ['back_squat', 'romanian_deadlift', 'plank', 'walking_lunge'],
  sat: ['goblet_squat', 'db_bench', 'one_arm_db_row', 'plank']
}
const swaps: Record<string, string[]> = {
  barbell_bench:['db_bench','machine_chest_press','pushup'],
  incline_db_press:['db_bench','machine_chest_press','incline_pushup'],
  lat_pulldown:['assisted_pullup','band_row','one_arm_db_row'],
  seated_cable_row:['one_arm_db_row','band_row'],
  db_shoulder_press:['seated_shoulder_machine','overhead_press'],
  overhead_press:['db_shoulder_press','seated_shoulder_machine'],
  back_squat:['goblet_squat','bodyweight_squat','leg_press'],
  goblet_squat:['bodyweight_squat','leg_press','static_split_squat'],
  leg_press:['goblet_squat','bodyweight_squat','static_split_squat'],
  romanian_deadlift:['db_rdl','hip_hinge_drill'],
  deadlift:['db_rdl','hip_hinge_drill'],
  walking_lunge:['static_split_squat'],
  hanging_leg_raise:['lying_leg_raise','plank'],
  db_bench:['machine_chest_press','pushup','incline_pushup'],
  one_arm_db_row:['seated_cable_row','band_row'],
  kb_swing:['db_rdl','hip_hinge_drill']
}
const timedReplacement: Record<string,string> = { plank:'20-40 sec' }
const repReplacement: Record<string,string> = {
  static_split_squat:'8-10 / leg', one_arm_db_row:'8-10 / arm',
  bodyweight_squat:'8-12', hip_hinge_drill:'8-12', lying_leg_raise:'8-12'
}

export function sessionBlocks(tpl: WorkoutTemplate, length: SessionLength = 'full') {
  if (length === 'full') return tpl.blocks
  return priority[tpl.day].slice(0, length === '20' ? 3 : 4)
    .map(id => tpl.blocks.find(b => b.exerciseId === id))
    .filter((b): b is WorkoutBlock => !!b)
    .map(b => ({ ...b, plan: { ...b.plan, sets: length === '20' ? 2 : Math.min(3, b.plan.sets) } }))
}
export const hasEnteredSet = (e: ExerciseLog) => e.sets.some(s => s.done || s.reps > 0 || s.weight > 0)
export const emptySets = (sets: number) => Array.from({length:sets}, () => ({weight:0,reps:0,done:false}))
export const originalId = (log: ExerciseLog) => log.plannedExerciseId ?? log.exerciseId
export function swapOptions(blockId: string, session: WorkoutSession) {
  const current = session.exercises.find(e => originalId(e) === blockId)
  if (!current || hasEnteredSet(current)) return []
  const occupied = new Set(session.exercises.filter(e => e !== current).map(e => e.exerciseId))
  const alt = getExercise(blockId)?.easierAltId
  return [...new Set([blockId,...(swaps[blockId] ?? []),...(alt ? [alt] : [])])]
    .filter(id => id !== current.exerciseId && !occupied.has(id) && getExercise(id))
}
export function exercisePlan(block: WorkoutBlock, log: ExerciseLog) {
  if (block.exerciseId === log.exerciseId) return block.plan
  return { ...block.plan, reps: timedReplacement[log.exerciseId] ?? repReplacement[log.exerciseId] ??
    (/sec/.test(block.plan.reps) ? '8-12' : block.plan.reps) }
}
export function nextSet(session: WorkoutSession) {
  for (const [index,log] of session.exercises.entries()) {
    const set = log.sets.findIndex(s => !s.done)
    if (set >= 0) return { index, log, set }
  }
  return undefined
}
export function voiceTarget(reps: string) {
  const spoken = reps.replace(/\s*[-–]\s*/g, ' to ').replace(/\s*\/\s*/g, ' per ')
  return /sec/.test(spoken) ? 'Hold for ' + spoken.replace(/sec\b/g,'seconds') :
    'Aim for ' + (spoken.includes(' per ') ? spoken.replace(' per ', ' reps per ') : spoken + ' reps')
}
