import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { WORKOUTS, DAY_ORDER, PHASES, phaseForWeek, PROGRAM_START_ISO, PROGRAM_WEEKS } from '../data/program'
import { getExercise } from '../data/exercises'
import { NUTRITION_TARGETS } from '../data/nutrition'
import { useApp } from '../store/store'
import { todayISO, programWeek, fmtDate } from '../lib/dates'
import { Section } from '../components/ui'

export default function Program() {
  const nav = useNavigate()
  const { resetDemo, weightGoalKg, stepGoal, setGoals } = useApp()
  const [weight, setWeight] = useState(weightGoalKg?.toString() ?? '')
  const [steps, setSteps] = useState(stepGoal?.toString() ?? '')
  const [saved, setSaved] = useState(false)
  const week = programWeek(todayISO())
  const curPhase = phaseForWeek(week)

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">12-Week Plan</h1>
      <p className="text-sm text-muted mb-5">Starts {fmtDate(PROGRAM_START_ISO)} · fat loss + muscle gain</p>

      <div className="card mb-5 border-brand/30">
        <div className="label text-brand">Current phase · Week {week}/{PROGRAM_WEEKS}</div>
        <div className="text-xl font-bold mt-0.5">{curPhase.name}</div>
        <div className="text-sm text-muted mt-1">{curPhase.focus}</div>
      </div>

      <Section title="Your profile">
        <form className="card space-y-3" onSubmit={e => {
          e.preventDefault()
          setGoals(weight ? Number(weight) : undefined, steps ? Number(steps) : undefined)
          setSaved(true)
        }}>
          <p className="text-sm text-muted">Set optional goals. They stay on this device.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">Goal weight (kg)
              <input className="field mt-1" type="number" min="1" step="0.1" value={weight} onChange={e => { setWeight(e.target.value); setSaved(false) }} />
            </label>
            <label className="text-sm">Daily step goal
              <input className="field mt-1" type="number" min="1" step="1" value={steps} onChange={e => { setSteps(e.target.value); setSaved(false) }} />
            </label>
          </div>
          <button className="btn btn-primary" type="submit">Save goals</button>
          {saved && <span className="ml-3 text-sm" role="status">Saved</span>}
        </form>
      </Section>

      <Section title="Nutrition targets">
        <div className="card text-sm space-y-1">
          <div className="flex justify-between"><span className="text-muted">Calories</span><span className="font-semibold">{NUTRITION_TARGETS.kcalMin}-{NUTRITION_TARGETS.kcalMax} kcal/day</span></div>
          <div className="flex justify-between"><span className="text-muted">Protein</span><span className="font-semibold">{NUTRITION_TARGETS.proteinMin}-{NUTRITION_TARGETS.proteinMax} g/day</span></div>
          <div className="flex justify-between"><span className="text-muted">Water</span><span className="font-semibold">{NUTRITION_TARGETS.waterMl}+ ml/day</span></div>
          <div className="text-xs text-muted pt-1">Indian non-veg · chicken, fish, prawns, lamb</div>
        </div>
      </Section>

      <Section title="Weekly split">
        <div className="space-y-2">
          {DAY_ORDER.map(d => {
            const t = WORKOUTS[d]
            return (
              <button key={d} onClick={() => nav(`/workout/${d}`)} className="card w-full text-left active:scale-[0.99]">
                <div className="flex justify-between items-center">
                  <div>
                    <div className="label">{d === 'thu' ? 'Thursday' : d === 'fri' ? 'Friday' : 'Saturday'}</div>
                    <div className="font-bold text-lg">{t.title}</div>
                    <div className="text-xs text-muted">{t.blocks.map(b => getExercise(b.exerciseId)?.name).slice(0, 3).join(', ')}…</div>
                  </div>
                  <span className="text-brand text-xl">→</span>
                </div>
              </button>
            )
          })}
        </div>
      </Section>

      <Section title="Progression phases">
        <div className="card divide-y divide-line">
          {PHASES.map(p => (
            <div key={p.weeks} className={`py-2.5 first:pt-0 last:pb-0 ${p.name === curPhase.name ? '' : 'opacity-70'}`}>
              <div className="flex justify-between"><span className="font-semibold text-sm">{p.name}</span><span className="text-xs text-muted">{p.weeks}</span></div>
              <div className="text-xs text-muted mt-0.5">{p.focus}</div>
            </div>
          ))}
        </div>
      </Section>

      <div className="card mb-4">
        <div className="label mb-1">Account</div>
        <p className="text-xs text-muted mb-3">Your profile and logs are stored on this device.</p>
        <button className="btn btn-ghost w-full text-danger" onClick={() => { if (confirm('Clear this device’s profile and logs?')) resetDemo() }}>Clear local data</button>
      </div>
    </div>
  )
}
