import React, { useMemo, useState, useEffect, useRef } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import type { DayKey, WorkoutSession as WS, SetLog } from '../types'
import { WORKOUTS } from '../data/program'
import { getExercise } from '../data/exercises'
import { useApp, currentBodyWeightKg } from '../store/store'
import { todayISO, programWeek, fmtDate } from '../lib/dates'
import { overloadAdvice, lastLogFor, sessionCompletion } from '../lib/progression'
import { RestTimer } from '../components/RestTimer'
import { estimateSessionKcal, fmtDuration } from '../lib/calories'
import { ProgressRing, VideoArea } from '../components/ui'
import { emptySets, exercisePlan, hasEnteredSet, nextSet, originalId, sessionBlocks, swapOptions, voiceTarget, type SessionLength } from '../lib/guidedGym'


export default function WorkoutSession() {
  const { day } = useParams<{ day: DayKey }>()
  const nav = useNavigate()
  const { sessions, startOrGetSession, saveSession, body } = useApp()
  const dayKey = (day as DayKey) || 'thu'
  const tpl = WORKOUTS[dayKey]
  const dateISO = todayISO()

  const [session, setSession] = useState<WS>(() => startOrGetSession(dayKey, dateISO))
  const [restSec, setRestSec] = useState<number | null>(null)
  const [openIdx, setOpenIdx] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [voice, setVoice] = useState(false)
  const [effort, setEffort] = useState('')
  const voiceArmed = useRef(false)
  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const length = session.sessionLength ?? 'full'
  const canChangeLength = !session.finishedAt && !session.exercises.some(hasEnteredSet)
  const blocks = useMemo(() => sessionBlocks(tpl,length),[tpl,length])
  const history = useMemo(() => sessions.filter(s => s.id !== session.id && !s.id.startsWith('seed-')),[sessions,session.id])
  const current = nextSet(session)
  const currentExercise = current && getExercise(current.log.exerciseId)

  useEffect(() => () => { if (voiceArmed.current && canSpeak) speechSynthesis.cancel() },[])
  function speak(line: string) {
    if (!canSpeak || !voiceArmed.current) return
    try {
      const msg = new SpeechSynthesisUtterance(line)
      msg.lang = 'en-AU'
      msg.rate = .94
      speechSynthesis.cancel()
      speechSynthesis.speak(msg)
    } catch { /* the on-screen prompts still work */ }
  }
  function cue() {
    if (!current || !currentExercise) return 'All planned sets are marked done.'
    const block = blocks.find(b => b.exerciseId === originalId(current.log))
    if (!block) return currentExercise.name + '.'
    const plan = exercisePlan(block,current.log)
    const advice = overloadAdvice(plan,current.log.exerciseId,history)
    const entered = current.log.sets[current.set]?.weight
    const load = entered > 0 ? `Your logged weight is ${entered} kilograms.` :
      advice.suggestWeight ? `Your last logs suggest trying ${advice.suggestWeight} kilograms if it feels manageable.` :
      'Start light and use a load you can control.'
    const form = currentExercise.setup[0] ?? currentExercise.steps[0] ?? ''
    return `${currentExercise.name}. Set ${current.set+1} of ${plan.sets}. ${voiceTarget(plan.reps)}. ${load} ${form}`
  }

  useEffect(() => {
    const start = session.startedAt ? new Date(session.startedAt).getTime() : Date.now()
    const tick = () => setElapsed(Math.floor((Date.now() - start) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [session.startedAt])

  const weightKg = currentBodyWeightKg(body)
  const liveKcal = weightKg == null ? undefined : estimateSessionKcal({ ...session, durationSec: elapsed }, weightKg)

  const plannedSetsById = useMemo(() => {
    const m: Record<string, number> = {}
    blocks.forEach(b => {
      const e=session.exercises.find(log=>originalId(log)===b.exerciseId)
      if(e)m[e.exerciseId]=b.plan.sets
    })
    return m
  }, [blocks,session.exercises])

  const completion = sessionCompletion(session, plannedSetsById)

  function update(next: WS) {
    const withPct = { ...next, completedPct: sessionCompletion(next, plannedSetsById) }
    setSession(withPct)
    saveSession(withPct)
  }

  function chooseLength(value: SessionLength) {
    if (!canChangeLength || value === length) return
    const fresh = sessionBlocks(tpl,value).map(b => ({exerciseId:b.exerciseId, sets:emptySets(b.plan.sets)}))
    update({ ...session, sessionLength:value, exercises:fresh })
    setOpenIdx(0)
    setEffort('')
  }

  function applySwap(blockId: string, alt: string) {
    if (session.finishedAt || !swapOptions(blockId,session).includes(alt)) return
    update({ ...session, exercises:session.exercises.map(log => originalId(log) === blockId ? {
      ...log, exerciseId:alt, plannedExerciseId:alt===blockId?undefined:blockId, sets:emptySets(log.sets.length)
    }:log) })
    setEffort('')
    speak(`Swapped to ${getExercise(alt)?.name ?? 'the new exercise'}. Start with a light load.`)
  }

  function setSetVal(exId: string, setIdx: number, patch: Partial<SetLog>) {
    update({
      ...session,
      exercises: session.exercises.map(e => e.exerciseId !== exId ? e : {
        ...e, sets: e.sets.map((s, i) => i === setIdx ? { ...s, ...patch } : s)
      })
    })
  }

  function promptSetInput(exerciseIndex: number, idx: number, reps: string, isWeight: boolean) {
    const label = isWeight ? 'Weight for set ' : (/sec/.test(reps) ? 'Seconds for set ' : 'Reps for set ')
    const field = document.getElementById('set-block-'+exerciseIndex)?.querySelector('input[aria-label="'+label+(idx+1)+'"]')
    if (field instanceof HTMLElement) field.focus()
  }

  function finish() {
    const start = session.startedAt ? new Date(session.startedAt).getTime() : Date.now()
    const durationSec = Math.max(0, Math.floor((Date.now() - start) / 1000))
    const withEnd = { ...session, finishedAt: new Date().toISOString(), durationSec }
    update({ ...withEnd, kcalBurned: weightKg == null ? undefined : estimateSessionKcal(withEnd, weightKg) })
    nav('/dashboard')
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => nav('/')} className="btn btn-ghost h-11 w-11 rounded-2xl text-xl">‹</button>
        <div className="flex-1">
          <div className="text-xs text-muted">Week {programWeek(dateISO)} · {fmtDate(dateISO)}</div>
          <h1 className="text-xl font-bold leading-tight">{tpl.title}</h1>
        </div>
        <ProgressRing pct={completion} size={52} stroke={6} />
      </div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="card py-3 flex items-center gap-3">
          <span className="text-xl">⏱</span>
          <div><div className="label">Duration</div><div className="text-lg font-bold tabular-nums">{fmtDuration(elapsed)}</div></div>
        </div>
        <div className="card py-3 flex items-center gap-3">
          <span className="text-xl">🔥</span>
          <div><div className="label">Est. burn</div><div className="text-lg font-bold">{liveKcal ?? '—'} <span className="text-xs text-muted">kcal</span></div></div>
        </div>
      </div>


      <section className="card mb-4 space-y-3" aria-labelledby="gym-coach-set">
        <div className="flex flex-wrap gap-2 justify-between items-center">
          <h2 id="gym-coach-set" className="font-bold">Gym Assist · Set coach</h2>
          {canSpeak && <button type="button" className="btn btn-ghost" aria-pressed={voice} onClick={() => {
            const enabled=!voiceArmed.current
            voiceArmed.current=enabled
            setVoice(enabled)
            if(enabled) { if(current)setOpenIdx(current.index); speak(cue()) }
            else speechSynthesis.cancel()
          }}>{voice?'Voice coach on':'Start voice coach'}</button>}
        </div>
        <div>
          <div className="text-sm text-muted mb-2">Session length{!canChangeLength && ' · chosen before logging'}</div>
          <div className="grid grid-cols-3 gap-2">
            {(['full','30','20'] as const).map(value => <button type="button" key={value}
              className={`btn ${length===value?'btn-primary':'btn-ghost'} min-h-11`}
              aria-pressed={length===value} disabled={!canChangeLength && length!==value}
              onClick={()=>chooseLength(value)}>{value==='full'?'Full plan':`~${value} min`}</button>)}
          </div>
        </div>
        <div className="rounded-2xl bg-panel2 border border-line px-3 py-2">
          <div className="label">Next set</div>
          <p className="font-semibold">{currentExercise && current ? `${currentExercise.name} · Set ${current.set+1} of ${current.log.sets.length}` : 'Planned sets complete'}</p>
        </div>
        {current && <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost" onClick={()=>{setOpenIdx(current.index); speak(cue());
              requestAnimationFrame(()=>document.getElementById('set-block-'+current.index)?.scrollIntoView({block:'nearest',behavior:'smooth'})); }}>Go to next set</button>
            <button type="button" className="btn btn-ghost" onClick={()=>{const message='Try the next lighter weight you have, or take more rest. Don’t force the remaining reps.';setEffort(message);speak(message)}}>Feels too heavy</button>
          </div>
          {effort && <p role="status" className="text-sm text-muted">{effort}</p>}
        </>}
        <p className="text-xs text-muted">Keep FitCoach open for voice and rest cues. Log your actual reps and weight after each set.</p>
      </section>

      <div className="space-y-3">
        {blocks.map((b, idx) => {
          const log = session.exercises.find(e => originalId(e) === b.exerciseId)
          const ex = log && getExercise(log.exerciseId)
          if (!log || !ex) return null
          const plan = exercisePlan(b,log)
          const alternatives = session.finishedAt ? [] : swapOptions(b.exerciseId,session)
          const open = openIdx === idx
          const doneSets = log.sets.filter(s => s.done).length
          const prev = lastLogFor(log.exerciseId, history)
          const advice = overloadAdvice(plan, log.exerciseId, history)
          return (
            <div key={b.exerciseId} id={'set-block-'+idx} className="card">
              <button className="w-full flex items-center gap-3 text-left" onClick={() => setOpenIdx(open ? -1 : idx)}>
                <div className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center font-bold text-sm ${doneSets === plan.sets ? 'bg-brand text-black' : 'bg-panel2 text-muted'}`}>
                  {doneSets === plan.sets ? '✓' : idx + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold leading-tight truncate">{ex.name}</div>
                  <div className="text-xs text-muted">{plan.sets} × {plan.reps} · rest {plan.restSec}s · {doneSets}/{plan.sets} done</div>
                </div>
                <span className="text-muted">{open ? '▾' : '▸'}</span>
              </button>

              {open && (
                <div className="mt-3 pt-3 border-t border-line space-y-3">
                  {alternatives.length > 0 && (
                    <details className="rounded-2xl bg-panel2 border border-line p-3">
                      <summary className="font-semibold cursor-pointer">Equipment busy? Swap exercise</summary>
                      <div className="grid gap-2 mt-3">{alternatives.map(id =>
                        <button type="button" key={id} className="btn btn-ghost justify-start text-left"
                          onClick={e=>{e.currentTarget.closest('details')!.open=false;applySwap(b.exerciseId,id)}}>
                          {getExercise(id)?.name}
                        </button>)}</div>
                    </details>
                  )}
                  {log.plannedExerciseId && <p className="text-sm text-muted">Swapped from {getExercise(log.plannedExerciseId)?.name}. Weights are logged against {ex.name}.</p>}
                  {ex.id==='bodyweight_squat' && <Link to="/gym-assist" className="btn btn-ghost w-full">Practise with camera form check</Link>}
                  <VideoArea url={ex.videoUrl} name={ex.name} />

                  {/* Progression recommendation */}
                  <div className={`rounded-2xl p-3 text-sm ${advice.tone === 'up' ? 'bg-brand2/20 border border-brand/30' : 'bg-panel2 border border-line'}`}>
                    <div className="font-semibold flex items-center gap-1">
                      {advice.tone === 'up' ? '⬆️' : advice.tone === 'info' ? '💡' : '➡️'} {advice.headline}
                    </div>
                    <div className="text-muted text-xs mt-1">{advice.detail}</div>
                  </div>

                  {prev && (
                    <div className="text-xs text-muted">
                      Previous ({fmtDate(prev.session.dateISO)}): {prev.log.sets.filter(s => s.done).map(s => `${s.weight}kg×${s.reps}`).join('  ·  ') || '—'}
                    </div>
                  )}

                  {/* Set logging grid */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-[28px_1fr_1fr_52px] gap-2 text-[11px] text-muted font-semibold px-1">
                      <span>SET</span><span>KG</span><span>REPS</span><span className="text-center">DONE</span>
                    </div>
                    {log.sets.map((s, i) => (
                      <div key={i} className={`grid grid-cols-[28px_1fr_1fr_52px] gap-2 items-center ${s.done ? 'opacity-70' : ''}`}>
                        <span className="text-sm font-bold text-muted text-center">{i + 1}</span>
                        <input type="number" inputMode="decimal" min={0} aria-label={'Weight for set '+(i+1)} className="field py-2.5 text-center" value={s.weight || ''}
                          placeholder={advice.suggestWeight ? String(advice.suggestWeight) : '0'}
                          onChange={e => setSetVal(log.exerciseId, i, { weight: parseFloat(e.target.value) || 0 })} />
                        <input type="number" inputMode="numeric" min={0} aria-label={(/sec/.test(plan.reps)?'Seconds':'Reps')+' for set '+(i+1)} className="field py-2.5 text-center" value={s.reps || ''}
                          placeholder="0"
                          onChange={e => setSetVal(log.exerciseId, i, { reps: parseInt(e.target.value) || 0 })} />
                        <button type="button" aria-label={s.done ? 'Unmark set '+(i+1) : 'Complete set '+(i+1)}
                          onClick={() => {
                          if (!s.done && (s.reps <= 0 || s.weight < 0)) { promptSetInput(idx, i, plan.reps, s.weight < 0); return }
                          setSetVal(log.exerciseId, i, { done: !s.done }); if (!s.done) { setEffort(''); setRestSec(plan.restSec); speak(`Set logged. Rest ${plan.restSec} seconds.`) } }}
                          className={`btn h-10 ${s.done ? 'btn-primary' : 'btn-ghost'}`}>{s.done ? '✓' : '○'}</button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button className="btn btn-ghost btn-lg" onClick={() => setRestSec(plan.restSec)}>⏱ Rest {plan.restSec}s</button>
                    <button className="btn btn-ghost btn-lg" onClick={() => nav(`/exercise/${ex.id}`)}>ℹ️ How-to</button>
                  </div>
                  {ex.easierAltId && (
                    <button className="w-full text-sm text-brand font-semibold py-1" onClick={() => nav(`/exercise/${ex.easierAltId}`)}>
                      Need it easier? → {getExercise(ex.easierAltId)?.name}
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="sticky bottom-4 mt-5">
        <button onClick={finish} className="btn btn-primary btn-lg w-full shadow-lg shadow-black/40">
          Finish workout · {completion}% complete
        </button>
      </div>

      {restSec !== null && <RestTimer seconds={restSec}
        onDone={() => speak(current ? 'Rest is over. ' + cue() : 'Rest is over. All planned sets are marked done.')}
        onClose={() => { setRestSec(null); if(voiceArmed.current && current)setOpenIdx(current.index); speak(cue()) }} />}
    </div>
  )
}
