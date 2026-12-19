import React, { useEffect, useRef, useState } from 'react'

export function RestTimer({ seconds, onClose, onDone }: { seconds: number; onClose: () => void; onDone?: () => void }) {
  const [left, setLeft] = useState(seconds)
  const [running, setRunning] = useState(true)
  const deadline = useRef(Date.now() + seconds * 1000)
  const announced = useRef(false)
  const remaining = () => Math.max(0,Math.ceil((deadline.current-Date.now())/1000))

  useEffect(() => {
    if (!running) return
    const tick = () => setLeft(remaining())
    tick()
    const timer = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [running])

  useEffect(() => {
    if (left > 0) { announced.current = false; return }
    if (announced.current) return
    announced.current = true
    try { navigator.vibrate?.(400) } catch {}
    onDone?.()
  }, [left, onDone])

  const change = (by: number) => {
    const next = Math.max(0, (running ? remaining() : left) + by)
    if (next > 0) announced.current = false
    deadline.current = Date.now() + next * 1000
    setLeft(next)
  }
  const pause = () => {
    if (running) setLeft(remaining())
    else deadline.current = Date.now() + left * 1000
    setRunning(!running)
  }
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')
  const pct = seconds > 0 ? Math.min(100,left / seconds * 100) : 0

  return (
    <div role="dialog" aria-modal="true" aria-label="Rest timer" className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center safe-bottom">
      <div className="card w-full max-w-md m-3 text-center">
        <div className="label">{left ? 'Rest timer' : 'Rest complete'}</div>
        <div className={`text-6xl font-bold my-3 tabular-nums ${left === 0 ? 'text-brand' : ''}`}>{mm}:{ss}</div>
        <div className="h-2 rounded-full bg-panel2 overflow-hidden mb-4">
          <div className="h-full bg-brand" style={{ width: pct + '%', transition: 'width 0.3s linear' }} />
        </div>
        <div className="grid grid-cols-4 gap-2 mb-3">
          {[-15, 15, 30, 60].map(d => (
            <button key={d} type="button" className="btn btn-ghost py-3" onClick={() => change(d)}>{d > 0 ? '+' : ''}{d}s</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-ghost btn-lg" onClick={pause} disabled={left === 0}>{running ? 'Pause' : 'Resume'}</button>
          <button type="button" className="btn btn-primary btn-lg" onClick={onClose}>{left ? 'End rest' : 'Next set'}</button>
        </div>
      </div>
    </div>
  )
}
