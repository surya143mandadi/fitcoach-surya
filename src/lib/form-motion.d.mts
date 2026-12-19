export interface Landmark { x: number; y: number; visibility: number }
export function kneeAngle(poses: Landmark[][], aspect: number): number | null
export function counter(): (angle: number | null, now: number) => {
  n: number; phase: 'setup' | 'ready' | 'moving' | 'bottom' | 'lost'; rep?: boolean; fast?: boolean
}
