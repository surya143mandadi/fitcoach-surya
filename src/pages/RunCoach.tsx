import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

type Step = { label: string; seconds: number; cue: string }
type Session = { name: string; detail: string; steps: Step[] }
const warm: Step = { label: 'Warm-up walk', seconds: 180, cue: 'Start with an easy walk.' }
const cool: Step = { label: 'Cool-down walk', seconds: 120, cue: 'Ease back to a comfortable walk.' }
const easy = (seconds: number): Step => ({ label: 'Easy jog', seconds, cue: 'Easy jog. Keep a pace you could talk at.' })
const walk = (seconds: number): Step => ({ label: 'Recovery walk', seconds, cue: 'Slow to a walk and catch your breath.' })
const plans: Record<string, Session> = {
  start: { name: 'First run-walk', detail: '20 min · six 1-minute jogs', steps: [warm, ...Array.from({ length: 6 }, () => [easy(60), walk(90)]).flat(), cool] },
  build: { name: 'Longer intervals', detail: '25 min · five 3-minute jogs', steps: [warm, ...Array.from({ length: 5 }, () => [easy(180), walk(60)]).flat(), cool] },
  steady: { name: 'Steady easy run', detail: '30 min · easy continuous pace', steps: [warm, easy(1500), cool] }
}
type Run = { date: string; name: string; seconds: number; metres: number | null }
type Fix = { lat: number; lon: number; time: number; accuracy: number }
const LOG = 'fitcoach-surya-run-log-v1'
const clock = (sec: number) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
const paceSeconds = (sec: number, metres: number) => Math.round(sec * 1000 / metres)
const distance = (a: Fix, b: Fix) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)))
}
function stageAt(steps: Step[], elapsed: number) {
  let left = elapsed
  for (let i = 0; i < steps.length; i++) {
    if (left < steps[i].seconds) return { step: steps[i], i, remaining: steps[i].seconds - left }
    left -= steps[i].seconds
  }
  return null
}
function readRuns(): Run[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LOG) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((e): e is Run => e && typeof e.name === 'string' && typeof e.date === 'string' &&
      Number.isFinite(e.seconds) && (e.metres === null || Number.isFinite(e.metres))).slice(0, 20)
  } catch { return [] }
}

export default function RunCoach() {
  const [choice, setChoice] = useState('start')
  const [state, setState] = useState<'ready' | 'running' | 'paused' | 'done'>('ready')
  const [elapsed, setElapsed] = useState(0)
  const [metres, setMetres] = useState(0)
  const [gps, setGps] = useState(false)
  const [gpsNote, setGpsNote] = useState('')
  const [note, setNote] = useState('')
  const [runs, setRuns] = useState(readRuns)
  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const [voice, setVoice] = useState(canSpeak)
  const started = useRef(0), carried = useRef(0), lastPhase = useRef(-1), lastKm = useRef(0)
  const lastFix = useRef<Fix | null>(null), distanceRef = useRef(0), voiceRef = useRef(voice), spoke = useRef(false)
  const plan = plans[choice]
  const total = plan.steps.reduce((n, s) => n + s.seconds, 0)
  const phase = stageAt(plan.steps, elapsed)
  const currentSeconds = () => Math.min(total, Math.floor((carried.current + (performance.now() - started.current)) / 1000))
  function speak(words: string) {
    if (!canSpeak || !voiceRef.current) return
    try {
      const u = new SpeechSynthesisUtterance(words); u.lang = 'en-AU'; u.rate = .95
      speechSynthesis.cancel(); speechSynthesis.speak(u); spoke.current = true
    } catch {}
  }
  function pause(message = '') {
    carried.current += performance.now() - started.current
    setElapsed(Math.min(total, Math.floor(carried.current / 1000)))
    setState('paused'); setNote(message)
    if (spoke.current) speechSynthesis.cancel()
  }
  function finish() {
    if (state === 'running') setElapsed(currentSeconds())
    setState('done'); setNote(''); speak('Session complete.')
  }
  function startOrResume() {
    if (state === 'ready') {
      carried.current = 0; lastPhase.current = -1; lastKm.current = 0; distanceRef.current = 0
      setElapsed(0); setMetres(0)
    }
    started.current = performance.now()
    const step = stageAt(plan.steps, Math.floor(carried.current / 1000))
    lastPhase.current = step?.i ?? -1
    if (step) speak(step.step.cue)
    setNote(''); setState('running')
  }
  useEffect(() => {
    if (state !== 'running') return
    const tick = () => {
      const s = currentSeconds(); setElapsed(s)
      const here = stageAt(plan.steps, s)
      if (!here) { setState('done'); speak('Session complete.'); return }
      if (here.i !== lastPhase.current) { lastPhase.current = here.i; speak(here.step.cue) }
    }
    const id = window.setInterval(tick, 230)
    const hidden = () => { if (document.hidden) pause('Paused when FitCoach left the screen. Resume when ready.') }
    document.addEventListener('visibilitychange', hidden)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', hidden) }
  }, [state, choice])
  useEffect(() => () => { if (spoke.current) speechSynthesis.cancel() }, [])
  useEffect(() => {
    if (state !== 'running' || !gps) return
    if (!navigator.geolocation) { setGpsNote('GPS is unavailable; the timer still works.'); return }
    let active = true
    lastFix.current = null
    setGpsNote('Waiting for a clear GPS signal…')
    const watch = navigator.geolocation.watchPosition(pos => {
      if (!active || document.hidden) return
      const { latitude: lat, longitude: lon, accuracy } = pos.coords
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || accuracy > 30) {
        setGpsNote('GPS signal is weak. Distance may be incomplete.'); return
      }
      const fix = { lat, lon, accuracy, time: pos.timestamp }, prev = lastFix.current
      setGpsNote('GPS on · distance and pace are estimates.')
      if (!prev || fix.time - prev.time > 30000) { lastFix.current = fix; return }
      const seconds = (fix.time - prev.time) / 1000, change = distance(prev, fix)
      if (seconds <= 0 || change < Math.max(6, (accuracy + prev.accuracy) / 2)) return
      lastFix.current = fix
      if (change / seconds > 9) return
      distanceRef.current += change; setMetres(distanceRef.current)
      const km = Math.floor(distanceRef.current / 1000)
      if (km > lastKm.current) {
        lastKm.current = km
        const p = paceSeconds(currentSeconds(), distanceRef.current)
        speak(km + (km === 1 ? ' kilometre. ' : ' kilometres. ') + 'Average pace ' + Math.floor(p / 60) + ' minutes ' + (p % 60) + ' seconds per kilometre.')
      }
    }, error => {
      if (active) setGpsNote(error.code === 1 ? 'Location not allowed. The timer still works.' : 'GPS unavailable for now. The timer still works.')
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 })
    return () => { active = false; navigator.geolocation.clearWatch(watch); lastFix.current = null }
  }, [state, gps, choice])

  function save() {
    if (!elapsed) return
    const row = { date: new Date().toISOString(), name: plan.name, seconds: elapsed, metres: metres >= 20 ? Math.round(metres) : null }
    const updated = [row, ...runs].slice(0, 20)
    setRuns(updated)
    try { localStorage.setItem(LOG, JSON.stringify(updated)); setNote('Run saved on this device.') }
    catch { setNote('Run is visible for this visit only. Browser storage is unavailable.') }
    setState('ready')
  }
  const average = metres >= 100 && elapsed > 0 ? clock(paceSeconds(elapsed, metres)) + ' /km' : '—'

  return (
    <div className="space-y-4">
      <header><Link to="/" className="text-sm text-brand">Back to Today</Link><h1 className="text-2xl font-extrabold mt-2">Run Coach</h1><p className="text-sm text-muted">Timed sessions with spoken cues and optional GPS.</p></header>
      <section className="card space-y-4" aria-label="Running session">
        {state === 'ready' ? <>
          <fieldset className="space-y-2"><legend className="font-bold mb-2">Choose a session</legend>
            {Object.entries(plans).map(([id, p]) => <label key={id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
              <input type="radio" name="run-session" checked={choice === id} onChange={() => setChoice(id)} />
              <span><strong>{p.name}</strong><span className="block text-sm text-muted">{p.detail}</span></span>
            </label>)}
          </fieldset>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={gps} onChange={e => setGps(e.target.checked)} /> Estimate distance and pace with GPS</label>
        </> : <>
          <h2 className="font-bold text-lg" role="status">{state === 'done' ? 'Session finished' : state === 'paused' ? 'Paused' : phase?.step.label}</h2>
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-sm text-muted">Elapsed</p><strong className="text-2xl tabular-nums">{clock(elapsed)}</strong></div>
            <div><p className="text-sm text-muted">Interval left</p><strong className="text-2xl tabular-nums">{state==='done'?'0:00':clock(phase?.remaining ?? 0)}</strong></div>
          </div>
          {gps && <div className="text-sm"><p>{(metres / 1000).toFixed(2)} km · Avg {average}</p><p className="text-muted">{gpsNote}</p></div>}
        </>}
        {canSpeak && <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={voice} onChange={e => {
          voiceRef.current = e.target.checked; setVoice(e.target.checked)
          if (e.target.checked) speak('Voice cues on.'); else if (spoke.current) speechSynthesis.cancel()
        }} /> Spoken cues</label>}
        <div className="flex flex-wrap gap-2">
          {state === 'ready' && <button className="btn btn-primary" onClick={startOrResume}>Start session</button>}
          {state === 'running' && <button className="btn btn-primary" onClick={() => pause()}>Pause</button>}
          {state === 'paused' && <button className="btn btn-primary" onClick={startOrResume}>Resume</button>}
          {(state === 'paused' || state === 'running') && <button className="btn btn-ghost" onClick={finish}>Finish</button>}
          {state === 'done' && <><button className="btn btn-primary" onClick={save} disabled={elapsed === 0}>Save session</button><button className="btn btn-ghost" onClick={() => { setState('ready'); setNote('') }}>Done without saving</button></>}
        </div>
        {note && <p className="text-sm text-brand" role="status">{note}</p>}
        <p className="text-sm text-muted">Keep FitCoach open and the screen unlocked. The timer pauses in the background. If you enable GPS, location stays on your device. Only the estimated total distance is saved, never your route.</p>
      </section>
      <section className="card" aria-label="Recent runs"><h2 className="font-bold">Recent runs</h2>
        {!runs.length && <p className="text-sm text-muted mt-1">Saved sessions appear here.</p>}
        {runs.slice(0, 5).map((r, i) => <div key={r.date + i} className="mt-2 text-sm"><strong>{r.name}</strong><p className="text-muted">{new Date(r.date).toLocaleDateString()} · {clock(r.seconds)}{r.metres != null ? ' · ' + (r.metres / 1000).toFixed(2) + ' km' : ''}</p></div>)}
      </section>
    </div>
  )
}
