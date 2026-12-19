import React, { useEffect, useRef, useState } from 'react'
import { BackHeader } from '../components/ui'
import { counter, kneeAngle, type Landmark } from '../lib/form-motion.mjs'

type Engine = { estimate: (input: HTMLVideoElement) => Landmark[][] }
let enginePromise: Promise<Engine> | null = null
function loadEngine() {
  const path = new URL(import.meta.env.BASE_URL + 'form-engine.mjs', document.baseURI).href
  return enginePromise ??= import(/* @vite-ignore */ path)
    .then(mod => mod.openPose() as Promise<Engine>)
    .catch(err => { enginePromise = null; throw err })
}

export default function GymAssist() {
  const [running, setRunning] = useState(false)
  const [visible, setVisible] = useState(false)
  const [status, setStatus] = useState('Camera off.')
  const [count, setCount] = useState(0)
  const voiceAvailable = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const [voice, setVoice] = useState(voiceAvailable)
  const enabled = useRef(voice)
  const video = useRef<HTMLVideoElement>(null)
  const camera = useRef<MediaStream | null>(null)
  const frame = useRef(0)
  const token = useRef(0)
  const active = useRef(false)
  const reps = useRef(0)

  function speak(words: string) {
    if (!voiceAvailable || !enabled.current) return
    try {
      const u = new SpeechSynthesisUtterance(words)
      u.lang = 'en-AU'
      u.rate = 0.95
      speechSynthesis.speak(u)
    } catch { /* the on-screen cues still work */ }
  }
  function release() {
    ++token.current
    const wasActive = active.current
    active.current = false
    cancelAnimationFrame(frame.current)
    camera.current?.getTracks().forEach(track => track.stop())
    camera.current = null
    if (video.current) video.current.srcObject = null
    if (wasActive && voiceAvailable) speechSynthesis.cancel()
  }
  function stop(note: string) {
    release()
    setRunning(false)
    setVisible(false)
    setStatus(note)
  }
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && active.current) stop('Camera stopped while the app was in the background.')
    }
    const onExit = () => {
      if (active.current) stop('Camera off. Start a new check when ready.')
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onExit)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onExit)
      release()
    }
  }, [])

  async function start() {
    if (active.current) return
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setStatus('Camera access is unavailable here. Open the FitCoach link directly in Safari or Chrome.')
      return
    }
    const id = ++token.current
    active.current = true
    reps.current = 0
    setCount(0)
    setRunning(true)
    setStatus('Waiting for camera permission…')
    speak('Starting form check.')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      })
      const preview = video.current
      if (id !== token.current || !preview) { stream.getTracks().forEach(t => t.stop()); return }
      camera.current = stream
      for (const t of stream.getVideoTracks()) t.onended = () => {
        if (id === token.current) stop('Camera disconnected. Start again when ready.')
      }
      preview.srcObject = stream
      setVisible(true)
      setStatus('Loading the form check on your device…')
      await preview.play()
      if (id !== token.current) return
      const engine = await loadEngine()
      if (id !== token.current) return
      const track = counter()
      let lastFrame = 0, seenVideoTime = -1, lastRep = -Infinity, lastSpeech = -Infinity
      let prior = '', repCue = ''
      setStatus('Stand upright, side-on, with your whole body in view.')

      function step(now: number) {
        if (id !== token.current || !preview) return
        if (now - lastFrame >= 90 && preview.readyState >= 2 && preview.videoWidth && preview.currentTime !== seenVideoTime) {
          lastFrame = now
          seenVideoTime = preview.currentTime
          try {
            const result = track(kneeAngle(engine.estimate(preview), preview.videoWidth / preview.videoHeight), now)
            if (result.rep) {
              reps.current = result.n
              setCount(result.n)
              lastRep = now
              repCue = result.fast ? 'Try lowering a little more slowly on your next rep.' : 'Rep ' + result.n + ' counted.'
              setStatus(repCue)
              if (now - lastSpeech > 2000) {
                speak(result.fast ? 'Rep ' + result.n + '. Try lowering more slowly.' : String(result.n))
                lastSpeech = now
              }
            } else if (result.phase === 'lost') {
              setStatus('Turn side-on. Step back so your shoulders, hips, knees and feet stay in frame.')
            } else if (result.phase === 'setup') {
              setStatus('Stand upright and hold still to begin.')
            } else if (now - lastRep > 2400) {
              setStatus(result.phase === 'ready' ? 'Ready. Start your squat.' : 'Tracking movement…')
              if (prior === 'setup' && result.phase === 'ready' && now - lastSpeech > 2500) {
                speak('Ready. Start your squat.')
                lastSpeech = now
              }
            } else setStatus(repCue)
            prior = result.phase
          } catch {
            stop('Form check couldn’t run on this device. Try reopening FitCoach in Safari.')
            return
          }
        }
        frame.current = requestAnimationFrame(step)
      }
      frame.current = requestAnimationFrame(step)
    } catch (error) {
      if (id !== token.current) return
      const name = error instanceof Error ? error.name : ''
      const message = name === 'NotAllowedError' ? 'Camera permission is off. Allow camera access in your browser and try again.' :
        name === 'NotFoundError' ? 'No camera found. Open FitCoach directly on your phone.' :
        'Couldn’t start form check. Check your connection and reopen FitCoach in Safari.'
      stop(message)
    }
  }

  return (
    <div>
      <BackHeader title="Gym Assist" subtitle="Camera form check · Beta" />
      <section className="card space-y-4" aria-labelledby="form-exercise">
        <div>
          <h2 id="form-exercise" className="text-lg font-bold">Bodyweight squats</h2>
          <p className="text-sm text-muted mt-1">Counts clearly tracked reps and gives a spoken cue if you lower too quickly.</p>
        </div>
        <ol className="list-decimal pl-5 space-y-1 text-sm text-muted">
          <li>Prop your phone at hip height, directly to your side.</li>
          <li>Keep your shoulders, hips, knees and feet in frame, with no one else visible.</li>
          <li>Stand upright until the coach says “Ready,” then start your practice reps.</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          {running
            ? <button type="button" className="btn btn-primary" onClick={() => stop('Camera off. Reps this check: ' + reps.current + '.')}>Stop camera</button>
            : <button type="button" className="btn btn-primary" onClick={start}>Start camera check</button>}
          {voiceAvailable && <button type="button" className="btn btn-ghost" aria-pressed={voice} onClick={() => {
            enabled.current = !enabled.current
            setVoice(enabled.current)
            if (enabled.current) speak('Voice cues on.')
            else speechSynthesis.cancel()
          }}>{voice ? 'Voice cues on' : 'Voice cues off'}</button>}
        </div>
        <div className={visible ? 'relative rounded-2xl overflow-hidden bg-black border border-line' : 'hidden'}>
          <video ref={video} autoPlay muted playsInline className="block w-full max-h-[45vh] object-contain" aria-label="Live camera preview" />
          <div className="absolute top-2 right-2 bg-ink border border-line px-2 py-1 rounded-xl text-sm">Reps <strong className="text-brand text-xl ml-1 tabular-nums">{count}</strong></div>
        </div>
        <p className="font-semibold text-brand min-h-[3rem]" role="status">{status}</p>
        <p className="text-sm text-muted">Camera frames stay on your device. Nothing is recorded or uploaded, and the microphone is off. This beta checks pace for bodyweight squats only. It doesn’t tell you whether a lift is safe or add anything to your workout log.</p>
      </section>
    </div>
  )
}
