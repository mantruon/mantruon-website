import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'

/* =====================================================
   Scene marks: tagged lines switch the background scene
   ===================================================== */

const MarkContext = createContext<(mark: string, on: boolean) => void>(() => {})

// Order matters: the furthest mark the reader has reached decides the scene
const ORDER = [
    'village', 'blood', 'petals', 'plane', 'foreign', 'time', 'college', 'rigs', 'sick', 'pills', 'racing', 'bandaid',
    'bile', 'ocean', 'wake', 'plague', 'cough', 'jewels', 'splat',
] as const

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* =====================================================
   Scroll speed: the faster you scroll, the faster things play out
   ===================================================== */

// Tweak these three to taste
const MAX_RATE = 4 // how much faster everything runs at full scroll speed
const SLOW_PX_S = 500 // at or below this scroll speed (px/second), animations run at normal speed
const FAST_PX_S = 2600 // at or above this, animations run at MAX_RATE

let flow = 1 // current speed multiplier, shared with the timers and canvases below

function useScrollSpeed() {
    useEffect(() => {
        if (reducedMotion()) return
        const root = document.querySelector('.poem-root')
        if (!root) return

        let raf = 0
        let lastY = window.scrollY
        let last = performance.now()
        let v = 0 // smoothed scroll speed in px/s

        const frame = (now: number) => {
            raf = requestAnimationFrame(frame)
            const dt = Math.max(0.001, (now - last) / 1000)
            last = now

            const y = window.scrollY
            const instant = Math.abs(y - lastY) / dt
            lastY = y

            // quick to speed up, slow to settle back down
            const k = instant > v ? 14 : 2.2
            v += (instant - v) * (1 - Math.exp(-k * dt))

            const t = Math.min(1, Math.max(0, (v - SLOW_PX_S) / (FAST_PX_S - SLOW_PX_S)))
            flow = 1 + (MAX_RATE - 1) * t

            // speed up every one-off animation inside the poem (loops like the bobbing stay as they are)
            for (const a of document.getAnimations()) {
                const fx = a.effect as KeyframeEffect | null
                if (!fx || !fx.target || !root.contains(fx.target)) continue
                if (fx.getComputedTiming().iterations === Infinity) continue
                if (Math.abs(a.playbackRate - flow) > 0.01) a.playbackRate = flow
            }
        }
        raf = requestAnimationFrame(frame)

        return () => {
            cancelAnimationFrame(raf)
            flow = 1
        }
    }, [])
}

/* =====================================================
   Sequencing: a line only appears once every earlier
   line has appeared and settled
   ===================================================== */

interface LineState {
    reached: boolean // has crossed the reveal line (or is above the screen)
    above: boolean // scrolled fully past the top of the screen
    settled: boolean // its entrance animation has finished
}

interface Seq {
    seen: Set<number>
    report: (id: number, patch: Partial<LineState>) => void
    forget: (id: number) => void
    nextId: () => number
}

const SeqContext = createContext<Seq>({
    seen: new Set<number>(),
    report: () => {},
    forget: () => {},
    nextId: () => 0,
})

function useLine<T extends HTMLElement>(settle = 900, mark?: string) {
    const seq = useContext(SeqContext)
    const setMark = useContext(MarkContext)
    const ref = useRef<T>(null)
    const [id] = useState(() => seq.nextId())
    const { report, forget } = seq
    const seen = seq.seen.has(id)

    useEffect(() => {
        report(id, {})
        return () => forget(id)
    }, [id, report, forget])

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const observer = new IntersectionObserver(
            ([entry]) => {
                const above = !entry.isIntersecting && entry.boundingClientRect.top < 0
                report(id, { reached: entry.isIntersecting || above, above })
            },
            { rootMargin: '0px 0px -15% 0px', threshold: 0 }
        )
        observer.observe(el)
        return () => observer.disconnect()
    }, [id, report])

    useEffect(() => {
        if (!seen) {
            report(id, { settled: false })
            return
        }
        const t = window.setTimeout(() => report(id, { settled: true }), settle / flow)
        return () => window.clearTimeout(t)
    }, [seen, id, settle, report])

    useEffect(() => {
        if (mark) setMark(mark, seen)
    }, [mark, seen, setMark])

    return [ref, seen] as const
}

/* ---------- helpers ---------- */

// Writes scroll progress (0 to 1) through a tall section into a CSS variable
function useStickyProgress<T extends HTMLElement>(onProgress?: (p: number) => void) {
    const ref = useRef<T>(null)
    const cb = useRef(onProgress)

    useEffect(() => {
        cb.current = onProgress
    })

    useEffect(() => {
        const el = ref.current
        if (!el) return
        let raf = 0

        const update = () => {
            const { top, height } = el.getBoundingClientRect()
            const travel = Math.max(1, height - window.innerHeight)
            const p = Math.min(1, Math.max(0, -top / travel))
            el.style.setProperty('--p', p.toFixed(3))
            cb.current?.(p)
        }
        const onScroll = () => {
            cancelAnimationFrame(raf)
            raf = requestAnimationFrame(update)
        }

        update()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', onScroll)
        return () => {
            cancelAnimationFrame(raf)
            window.removeEventListener('scroll', onScroll)
            window.removeEventListener('resize', onScroll)
        }
    }, [])

    return ref
}

const rand = (n: number) => {
    const x = Math.sin(n * 127.1) * 43758.5453
    return x - Math.floor(x)
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

// Splits text into words of {character, index} so lines can't break mid-word
function wordsOf(text: string) {
    let k = 0
    return text.split(' ').map(word => {
        const chars = word.split('').map(ch => ({ ch, k: k++ }))
        k++ // the space after the word
        return chars
    })
}

function Spelled({ text, render }: { text: string; render: (ch: string, k: number) => ReactNode }) {
    return (
        <>
            {wordsOf(text).map((chars, wi) => (
                <Fragment key={wi}>
                    {wi > 0 && ' '}
                    <span className="nw">{chars.map(c => render(c.ch, c.k))}</span>
                </Fragment>
            ))}
        </>
    )
}

function Words({ text }: { text: string }) {
    return (
        <>
            {text.split(' ').map((word, i) => (
                <span key={i} className="w" style={{ '--i': i } as CSSProperties}>
                    {word}{' '}
                </span>
            ))}
        </>
    )
}

function Letters({ text }: { text: string }) {
    return (
        <>
            {text.split('').map((ch, i) => (
                <span
                    key={i}
                    className="ch"
                    style={{
                        '--i': i,
                        '--dx': `${(rand(i) - 0.5) * 140}px`,
                        '--dy': `${(rand(i + 50) - 0.5) * 120}px`,
                        '--rot': `${(rand(i + 99) - 0.5) * 120}deg`,
                    } as CSSProperties}
                >
                    {ch}
                </span>
            ))}
        </>
    )
}

function MeltLetters({ text }: { text: string }) {
    return (
        <span className="melt">
            {text.split('').map((ch, i) => (
                <span key={i} className="mc" style={{ '--i': i } as CSSProperties}>
                    {ch}
                </span>
            ))}
        </span>
    )
}

// "flesh": letters that get chopped apart
function Chop({ text }: { text: string }) {
    return (
        <>
            {text.split('').map((ch, i) => (
                <span key={i} className="fl" style={{ '--i': i } as CSSProperties}>
                    {ch}
                </span>
            ))}
        </>
    )
}

// Letters that topple like dominoes
function Dominoes({ text }: { text: string }) {
    return (
        <Spelled
            text={text}
            render={(ch, k) => (
                <span key={k} className="dom" style={{ '--i': k } as CSSProperties}>
                    {ch}
                </span>
            )}
        />
    )
}

// Letters the blip can light up
function NLetters({ text }: { text: string }) {
    return <Spelled text={text} render={(ch, k) => <span key={k} className="nl">{ch}</span>} />
}

// Words that bounce on the waves. `same` gives every word the same bounce phase.
function Bob({ text, start, same = false }: { text: string; start: number; same?: boolean }) {
    return (
        <>
            {text.split(' ').map((w, i) => (
                <span key={i} className="bob" style={{ '--i': same ? start : start + i } as CSSProperties}>
                    {w}{' '}
                </span>
            ))}
        </>
    )
}

// A line whose letters crack in two, left to right, as you scroll
function Crack({ text }: { text: string }) {
    const ref = useRef<HTMLSpanElement>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        let raf = 0

        const update = () => {
            const top = el.getBoundingClientRect().top
            const vh = window.innerHeight
            const p = Math.min(1, Math.max(0, (0.85 * vh - top) / (0.5 * vh)))
            el.style.setProperty('--cp', p.toFixed(3))
        }
        const onScroll = () => {
            cancelAnimationFrame(raf)
            raf = requestAnimationFrame(update)
        }

        update()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', onScroll)
        return () => {
            cancelAnimationFrame(raf)
            window.removeEventListener('scroll', onScroll)
            window.removeEventListener('resize', onScroll)
        }
    }, [])

    const last = Math.max(1, text.length - 1)

    return (
        <span ref={ref} className="crack-wrap">
            <Spelled
                text={text}
                render={(ch, k) => (
                    <span
                        key={k}
                        className="cr"
                        style={{
                            '--n': k / last,
                            '--rt': `${(rand(k + 31) - 0.5) * 7}deg`,
                            '--y0': `${44 + rand(k + 1) * 18}%`,
                            '--y1': `${44 + rand(k + 2) * 18}%`,
                            '--y2': `${44 + rand(k + 3) * 18}%`,
                            '--y3': `${44 + rand(k + 4) * 18}%`,
                            '--y4': `${44 + rand(k + 5) * 18}%`,
                        } as CSSProperties}
                    >
                        <span className="cr-a">{ch}</span>
                        <span className="cr-b" aria-hidden="true">{ch}</span>
                    </span>
                )}
            />
        </span>
    )
}

function Line({ children, className = '', mark, settle = 900, style }: {
    children: ReactNode
    className?: string
    mark?: string
    settle?: number
    style?: CSSProperties
}) {
    const [ref, seen] = useLine<HTMLParagraphElement>(settle, mark)
    return (
        <p ref={ref} className={`pl ${className} ${seen ? 'seen' : ''}`} style={style}>
            {children}
        </p>
    )
}

// A block of lines that appear almost together, then drift slowly to the right margin as one
function DriftBlock({ lines, mark, settle = 7000 }: { lines: string[]; mark?: string; settle?: number }) {
    const [ref, seen] = useLine<HTMLDivElement>(settle, mark)
    return (
        <div ref={ref} className={`drift-block ${seen ? 'seen' : ''}`}>
            {lines.map((text, i) => (
                <p key={i} className="dl" style={{ '--i': i } as CSSProperties}>{text}</p>
            ))}
        </div>
    )
}

// Where each "petal" line floats: offset from center, tilt, sway speed
const petal = (ox: string, t0: string, t1: string, fs: string, fd: string) =>
    ({ '--ox': ox, '--t0': t0, '--t1': t1, '--fs': fs, '--fd': fd }) as CSSProperties

/* =====================================================
   Background scenes
   ===================================================== */

type Mode = 'off' | 'blood' | 'petals'
type CoughMode = 'off' | 'clear' | 'red' | 'splat'

type Particle = {
    x: number; y: number; vy: number; s: number; m: number; rate: number
    drift: number; phase: number; rot: number; vr: number
}
type Splat = { x: number; age: number }

function dropShape(ctx: CanvasRenderingContext2D, s: number, m: number) {
    // m = 0 is a teardrop, m = 1 is a petal
    const tip = lerp(-1.7, -1.9, m)
    const c1x = lerp(1.0, 2.0, m)
    const c1y = lerp(-0.3, -0.9, m)
    const c2x = lerp(1.1, 1.7, m)
    const c2y = lerp(0.9, 1.4, m)
    const bot = lerp(1.0, 0.8, m)
    ctx.moveTo(0, tip * s)
    ctx.bezierCurveTo(c1x * s, c1y * s, c2x * s, c2y * s, 0, bot * s)
    ctx.bezierCurveTo(-c2x * s, c2y * s, -c1x * s, c1y * s, 0, tip * s)
}

// A few blood drops that drip fast, then slower and slower, then turn into petals
function Particles({ mode }: { mode: Mode }) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const modeRef = useRef<Mode>(mode)

    useEffect(() => {
        modeRef.current = mode
    }, [mode])

    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return
        if (reducedMotion()) return
        const ctx = canvas.getContext('2d')
        if (!ctx) return

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        let w = 0
        let h = 0
        const resize = () => {
            w = window.innerWidth
            h = window.innerHeight
            canvas.width = w * dpr
            canvas.height = h * dpr
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        resize()
        window.addEventListener('resize', resize)

        const ps: Particle[] = []
        const splats: Splat[] = []

        let fade = 0
        let puddle = 0
        let time = 0
        let idle = false
        let drips = 0
        let nextDrip = 0
        let nextPetal = 0
        let prev: Mode = 'off'
        let last = performance.now()
        let raf = 0

        const make = (x: number, y: number, m: number, size: number): Particle => ({
            x, y, vy: m > 0 ? 40 : 0, s: size, m,
            rate: 0.5 + Math.random() * 1.0,
            drift: 0.6 + Math.random() * 0.8,
            phase: Math.random() * 6.28,
            rot: Math.random() * 6.28,
            vr: (Math.random() - 0.5) * 2.4,
        })

        const frame = (now: number) => {
            raf = requestAnimationFrame(frame)
            const dt = Math.min(0.05, (now - last) / 1000) * flow
            last = now
            time += dt
            const cur = modeRef.current

            if (cur !== prev) {
                if (cur === 'blood') {
                    drips = 0
                    nextDrip = time + 0.3
                }
                if (cur === 'petals') nextPetal = time
                prev = cur
            }

            fade += ((cur === 'off' ? 0 : 1) - fade) * Math.min(1, dt * 2.5)

            if (cur === 'off' && fade < 0.01) {
                if (!idle) {
                    ctx.clearRect(0, 0, w, h)
                    ps.length = 0
                    splats.length = 0
                    puddle = 0
                    idle = true
                }
                return
            }
            idle = false

            // blood: quick drips at first, then a longer and longer wait between them
            if (cur === 'blood' && time >= nextDrip && ps.length < 14) {
                ps.push(make(w * (0.12 + Math.random() * 0.76), -10, 0, 4.5 + Math.random() * 3))
                drips++
                nextDrip = time + Math.min(3.2, 0.16 * Math.pow(1.34, drips))
            }
            // petals: a gentle, steady trickle
            if (cur === 'petals' && time >= nextPetal && ps.length < 24) {
                ps.push(make(Math.random() * w * 1.1 - w * 0.1, -20, 0.7, 5 + Math.random() * 3))
                nextPetal = time + 0.45 + Math.random() * 0.5
            }

            ctx.clearRect(0, 0, w, h)
            const target = cur === 'petals' ? 1 : cur === 'blood' ? 0 : -1
            const wind = 70 + Math.sin(time * 0.5) * 30

            puddle += ((cur === 'blood' ? 1 : 0) - puddle) * Math.min(1, dt * 0.8)
            if (puddle > 0.01) {
                ctx.fillStyle = `rgba(130,20,28,${0.28 * puddle * fade})`
                ctx.fillRect(0, h - 10 * puddle, w, 10 * puddle)
            }

            for (let i = ps.length - 1; i >= 0; i--) {
                const p = ps[i]
                if (target >= 0) p.m += (target - p.m) * Math.min(1, dt * p.rate)
                const m = p.m

                // drops accelerate under gravity; petals ease toward a slow float
                p.vy += (1 - m) * 1500 * dt
                p.vy += (30 + p.drift * 26 - p.vy) * Math.min(1, m * dt * 4)
                p.y += p.vy * dt
                p.x += (wind * p.drift * m + Math.sin(time * 1.4 + p.phase) * 40 * m) * dt
                p.rot += p.vr * dt * m

                if (p.y > h + 20) {
                    if (p.m < 0.3 && cur === 'blood' && splats.length < 20) {
                        splats.push({ x: p.x, age: 0 })
                    }
                    ps.splice(i, 1)
                    continue
                }
                if (p.x > w + 60) {
                    ps.splice(i, 1)
                    continue
                }

                ctx.save()
                ctx.translate(p.x, p.y)
                ctx.rotate(p.rot * m)
                const r = Math.round(lerp(150, 240, m))
                const g = Math.round(lerp(24, 152, m))
                const b = Math.round(lerp(32, 180, m))
                ctx.fillStyle = `rgba(${r},${g},${b},${(0.55 + 0.1 * m) * fade})`
                ctx.beginPath()
                dropShape(ctx, p.s * (1 + 0.9 * m), m)
                ctx.fill()
                ctx.restore()
            }

            for (let i = splats.length - 1; i >= 0; i--) {
                const sp = splats[i]
                sp.age += dt
                if (sp.age > 0.7) {
                    splats.splice(i, 1)
                    continue
                }
                ctx.strokeStyle = `rgba(150,24,32,${(1 - sp.age / 0.7) * 0.5 * fade})`
                ctx.lineWidth = 2
                ctx.beginPath()
                ctx.ellipse(sp.x, h - 4, 6 + sp.age * 46, 2 + sp.age * 7, 0, 0, Math.PI * 2)
                ctx.stroke()
            }
        }
        raf = requestAnimationFrame(frame)

        return () => {
            cancelAnimationFrame(raf)
            window.removeEventListener('resize', resize)
        }
    }, [])

    return <canvas ref={canvasRef} className="particles" />
}

/* ---------- the coughing person (a simple pictogram) ---------- */

type Shot = {
    sx: number; sy: number; tx: number; ty: number
    t: number; dur: number; r: number; arc: number
}
type Blot = {
    x: number; y: number; r: number
    sat: { dx: number; dy: number; r: number }[]
    drip: number; maxDrip: number
}

// Drops fly from the mouth, splat across the screen, and turn from clear to red
function CoughScene({ on, mode }: { on: boolean; mode: CoughMode }) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const figRef = useRef<HTMLDivElement>(null)
    const mouthRef = useRef<SVGCircleElement>(null)
    const modeRef = useRef<CoughMode>(mode)

    useEffect(() => {
        modeRef.current = mode
    }, [mode])

    useEffect(() => {
        const canvas = canvasRef.current
        const fig = figRef.current
        const mouth = mouthRef.current
        if (!canvas || !fig || !mouth) return
        if (reducedMotion()) return
        const ctx = canvas.getContext('2d')
        if (!ctx) return

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        let w = 0
        let h = 0
        const resize = () => {
            w = window.innerWidth
            h = window.innerHeight
            canvas.width = w * dpr
            canvas.height = h * dpr
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        resize()
        window.addEventListener('resize', resize)

        const shots: Shot[] = []
        const blots: Blot[] = []
        let red = 0 // 0 = clear, 1 = red
        let blotAlpha = 0
        let nextBurst = 1
        let time = 0
        let idle = false
        let last = performance.now()
        let raf = 0

        const makeBlot = (x: number, y: number, r: number, heavy: boolean): Blot => {
            const sat = Array.from({ length: 3 + Math.floor(Math.random() * 4) }, () => {
                const ang = Math.random() * Math.PI * 2
                const dist = r * (1.3 + Math.random() * 1.3)
                return {
                    dx: Math.cos(ang) * dist,
                    dy: Math.sin(ang) * dist,
                    r: r * (0.14 + Math.random() * 0.24),
                }
            })
            const runs = Math.random() < (heavy ? 0.45 : 0.25)
            return { x, y, r, sat, drip: 0, maxDrip: runs ? 20 + Math.random() * 70 : 0 }
        }

        const burst = () => {
            const m = mouth.getBoundingClientRect()
            const sx = m.left + m.width / 2
            const sy = m.top + m.height / 2
            const heavy = modeRef.current === 'splat'
            const n = heavy ? 26 + Math.floor(Math.random() * 10) : 9 + Math.floor(Math.random() * 5)

            // how far across the screen the farthest drops land (0.5 = the center)
            const farEnd = Math.max(w * (heavy ? 0.62 : 0.52), sx + w * 0.2)

            // phones: spread across the whole width, and only below the person
            const narrow = w < 600
            const floor = Math.max(sy + h * 0.18, h * 0.45)

            for (let i = 0; i < n && shots.length < 90; i++) {
                const tx = narrow
                    ? lerp(w * 0.05, w * 0.95, Math.random())
                    : lerp(sx + w * 0.06, farEnd, Math.pow(Math.random(), 0.85))
                const ty = narrow
                    ? lerp(floor, h * 0.97, Math.pow(Math.random(), 0.6))
                    : lerp(sy - h * 0.03, h * 0.97, Math.pow(Math.random(), 0.4))
                shots.push({
                    sx,
                    sy,
                    tx,
                    ty,
                    t: -Math.random() * 0.2,
                    dur: 0.3 + Math.random() * 0.35,
                    r: heavy ? 4 + Math.random() * 8 : 2.6 + Math.random() * 4.4,
                    arc: 6 + Math.random() * 24, // a small hop, so drops never fly high
                })
            }
            // restart the lurch in time with the cough
            fig.classList.remove('hit')
            void fig.offsetWidth
            fig.classList.add('hit')
        }

        const frame = (now: number) => {
            raf = requestAnimationFrame(frame)
            const dt = Math.min(0.05, (now - last) / 1000) * flow
            last = now
            time += dt
            const cur = modeRef.current

            blotAlpha += ((cur === 'off' ? 0 : 1) - blotAlpha) * Math.min(1, dt * 2)
            if (cur === 'off') shots.length = 0

            if (cur === 'off' && blotAlpha < 0.02) {
                if (!idle) {
                    ctx.clearRect(0, 0, w, h)
                    blots.length = 0
                    red = 0
                    idle = true
                }
                nextBurst = time + 1.2
                return
            }
            idle = false

            red += ((cur === 'red' || cur === 'splat' ? 1 : 0) - red) * Math.min(1, dt * 1.1)

            if (cur === 'off') {
                nextBurst = time + 1.2
            } else if (time >= nextBurst) {
                burst()
                nextBurst = time + (cur === 'splat' ? 1.4 + Math.random() * 0.6 : 1.9 + Math.random() * 0.9)
            }

            ctx.clearRect(0, 0, w, h)

            // one color for everything: clear at first, blood red later
            const R = Math.round(lerp(176, 165, red))
            const G = Math.round(lerp(214, 18, red))
            const B = Math.round(lerp(236, 28, red))
            const fill = `rgba(${R},${G},${B},${lerp(0.5, 0.78, red).toFixed(2)})`
            const edge = `rgba(${Math.round(lerp(110, 120, red))},${Math.round(lerp(160, 10, red))},${Math.round(lerp(190, 20, red))},${lerp(0.5, 0.6, red).toFixed(2)})`

            // drops that have hit the screen
            ctx.globalAlpha = blotAlpha
            ctx.lineCap = 'round'
            for (const b of blots) {
                ctx.fillStyle = fill
                ctx.strokeStyle = edge
                ctx.lineWidth = 1
                ctx.beginPath()
                ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
                ctx.fill()
                ctx.stroke()
                for (const s of b.sat) {
                    ctx.beginPath()
                    ctx.arc(b.x + s.dx, b.y + s.dy, s.r, 0, Math.PI * 2)
                    ctx.fill()
                }
                if (b.maxDrip > 0) {
                    if (b.drip < b.maxDrip) b.drip += dt * (cur === 'splat' ? 9 : 4)
                    ctx.strokeStyle = fill
                    ctx.lineWidth = Math.max(1.5, b.r * 0.45)
                    ctx.beginPath()
                    ctx.moveTo(b.x, b.y)
                    ctx.lineTo(b.x, b.y + b.drip)
                    ctx.stroke()
                }
                if (red < 0.6) {
                    // glassy highlight on the clear drops
                    ctx.fillStyle = `rgba(255,255,255,${(0.55 * (1 - red)).toFixed(2)})`
                    ctx.beginPath()
                    ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, Math.PI * 2)
                    ctx.fill()
                }
            }
            ctx.globalAlpha = 1

            // drops in flight from the mouth
            for (let i = shots.length - 1; i >= 0; i--) {
                const s = shots[i]
                s.t += dt / s.dur
                if (s.t < 0) continue
                if (s.t >= 1) {
                    blots.push(makeBlot(s.tx, s.ty, s.r * 1.5, cur === 'splat'))
                    if (blots.length > 110) blots.shift()
                    shots.splice(i, 1)
                    continue
                }
                const e = 1 - Math.pow(1 - s.t, 2)
                const x = lerp(s.sx, s.tx, e)
                const y = lerp(s.sy, s.ty, e) - Math.sin(Math.PI * s.t) * s.arc
                const rr = lerp(s.r * 0.5, s.r, e)
                ctx.fillStyle = fill
                ctx.strokeStyle = edge
                ctx.lineWidth = 1
                ctx.beginPath()
                ctx.ellipse(x, y, rr * 1.4, rr, Math.atan2(s.ty - s.sy, s.tx - s.sx), 0, Math.PI * 2)
                ctx.fill()
                ctx.stroke()
            }
        }
        raf = requestAnimationFrame(frame)

        return () => {
            cancelAnimationFrame(raf)
            window.removeEventListener('resize', resize)
        }
    }, [])

    return (
        <>
            <div ref={figRef} className={`cough-fig ${on ? 'on' : ''}`}>
                <svg viewBox="0 0 300 300" aria-hidden="true">
                    <g className="upper">
                        <g className="pictogram">
                            <circle cx="150" cy="70" r="50" />
                            <path d="M83 198 L83 335 Q83 350 61 350 Q39 350 39 335 L39 205 Q39 155 92 152 Q150 140 208 152 Q261 155 261 205 L261 335 Q261 350 239 350 Q217 350 217 335 L217 198" />
                        </g>
                        <circle ref={mouthRef} cx="150" cy="92" r="2" className="mouth" />
                    </g>
                </svg>
            </div>
            <canvas ref={canvasRef} className="particles" />
        </>
    )
}

/* ---------- knocked-over pill bottle ---------- */

// tx/ty: where each pill ends up, relative to the bottle's mouth. hop: how high it jumps out.
const PILLS = [
    { tx: -28, ty: 46, hop: 38, rot: 200, d: 0.0, k: 0 },
    { tx: -62, ty: 48, hop: 56, rot: -260, d: 0.03, k: 1 },
    { tx: -96, ty: 45, hop: 44, rot: 330, d: 0.06, k: 2 },
    { tx: -132, ty: 49, hop: 62, rot: -190, d: 0.02, k: 3 },
    { tx: -166, ty: 46, hop: 50, rot: 280, d: 0.09, k: 0 },
    { tx: -46, ty: 40, hop: 30, rot: -310, d: 0.05, k: 1 },
    { tx: -82, ty: 42, hop: 70, rot: 240, d: 0.11, k: 2 },
    { tx: -118, ty: 44, hop: 36, rot: -170, d: 0.04, k: 3 },
    { tx: -152, ty: 41, hop: 58, rot: 350, d: 0.08, k: 0 },
    { tx: -192, ty: 47, hop: 46, rot: -230, d: 0.12, k: 1 },
    { tx: -74, ty: 50, hop: 26, rot: 160, d: 0.07, k: 2 },
    { tx: -108, ty: 39, hop: 64, rot: -290, d: 0.1, k: 3 },
    { tx: -140, ty: 50, hop: 34, rot: 210, d: 0.01, k: 0 },
    { tx: -214, ty: 46, hop: 52, rot: -320, d: 0.13, k: 1 },
]

function PillShape({ k }: { k: number }) {
    if (k === 1) return <circle r="8" fill="#f4efe4" />
    if (k === 3) return <circle r="7" fill="#e3b93f" />
    const color = k === 2 ? '#5b8fb9' : '#d9822b'
    return (
        <>
            <rect x="-15" y="-6.5" width="30" height="13" rx="6.5" fill={color} />
            <path d="M0 -6.5 H8.5 A6.5 6.5 0 0 1 8.5 6.5 H0 Z" fill="#f4efe4" />
        </>
    )
}

function PillScene({ on }: { on: boolean }) {
    return (
        <div className={`pillscene ${on ? 'on' : ''}`} aria-hidden="true">
            <svg viewBox="0 0 620 460" preserveAspectRatio="xMaxYMax meet">
                {/* the bottle, pivoting on its bottom-left corner as it tips over */}
                <g transform="translate(464 430)">
                    <g className="bottle">
                        <rect x="22" y="-258" width="68" height="30" rx="4" fill="#c4701f" />
                        <rect x="0" y="-232" width="112" height="232" rx="14" fill="#d9822b" />
                        <rect x="0" y="-168" width="112" height="100" fill="#f4efe4" />
                        <path d="M14 -146H98M14 -128H98M14 -110H66" stroke="#b8a98c" strokeWidth="3" fill="none" />
                    </g>
                </g>

                {/* the cap, rolled off to the side */}
                <g transform="translate(176 418) rotate(8)">
                    <rect className="cap" x="-20" y="-10" width="40" height="20" rx="4" fill="#f1ece0" />
                </g>

                {/* every pill leaves the mouth at the same moment */}
                <g transform="translate(208 374)">
                    {PILLS.map((p, i) => (
                        <g
                            key={i}
                            className="px"
                            style={{
                                '--tx': `${p.tx}px`,
                                '--ty': `${p.ty}px`,
                                '--hop': `${p.hop}px`,
                                '--rot': `${p.rot}deg`,
                                '--d': `${p.d}s`,
                            } as CSSProperties}
                        >
                            <g className="py">
                                <g className="pr">
                                    <PillShape k={p.k} />
                                </g>
                            </g>
                        </g>
                    ))}
                </g>
            </svg>
        </div>
    )
}

/* ---------- plane flying from Vietnam to California ---------- */

function PlaneScene({ on }: { on: boolean }) {
    return (
        <div className={`planescene ${on ? 'on' : ''}`} aria-hidden="true">
            <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid meet">
                <path className="land" d="M190 170 L235 160 L262 185 L240 215 L205 235 L225 270 L200 300 L215 340 L245 375 L262 420 L250 470 L225 510 L215 560 L185 610 L150 625 L140 585 L165 545 L175 500 L165 455 L185 410 L160 370 L150 320 L160 270 L150 225 Z" />
                <path className="land" d="M850 150 L985 150 L985 270 L1085 425 L1068 462 L1000 505 L960 478 L928 458 L903 462 L880 390 L858 330 L842 250 L838 195 Z" />
                <path className="route" d="M240 395 Q549 103.5 858 312" />

                <g transform="translate(240 395)">
                    <g className="plane-x">
                        <g className="plane-d">
                            <g className="plane-y">
                                <g className="plane-r">
                                    <path
                                        className="plane-body"
                                        d="M32 0 C28 -3 20 -4.5 8 -5 L-10 -28 L-18 -28 L-14 -5 L-30 -4 L-38 -12 L-42 -12 L-40 0 L-42 12 L-38 12 L-30 4 L-14 5 L-18 28 L-10 28 L8 5 C20 4.5 28 3 32 0 Z"
                                    />
                                </g>
                            </g>
                        </g>
                    </g>
                </g>
            </svg>
        </div>
    )
}

/* ---------- a knife chopping a cucumber on a cutting board ---------- */

const SLICES = [0, 1, 2, 3, 4, 5, 6, 7]
const BASE_RIGHT = 190 // right edge of the uncut base block
const PITCH = 22 // width of one slice
const TOP = 260 // top of the meat
const FLOOR = 300 // top of the board

export function KnifeScene({ on }: { on: boolean }) {
    return (
        <div className={`knifescene ${on ? 'on' : ''}`} aria-hidden="true">
            <svg viewBox="0 0 640 380">

                <g className="chop-all">
                    <rect className="kb-board" x="60" y={FLOOR} width="520" height="34" rx="9" />
                    <circle className="kb-hole" cx="92" cy="317" r="6" />

                    {/* the chef's knife (behind the meat) */}
                    <g className="k-slide">
                        <g className="k-rock">
                            <path className="k-blade" d="M2 74 C44 58 118 42 192 36 L196 36 L196 90 L58 90 C40 90 18 86 2 74 Z" />
                            <path className="k-bolster" d="M192 34 H206 V90 H192 Z" />
                            <rect className="k-handle" x="204" y="36" width="94" height="34" rx="15" />
                            <circle className="k-rivet" cx="226" cy="53" r="3.6" />
                            <circle className="k-rivet" cx="251" cy="53" r="3.6" />
                            <circle className="k-rivet" cx="276" cy="53" r="3.6" />
                        </g>
                    </g>

                    {/* the pork: a base block plus slices that get cut off its right-hand end */}
                    <g className="pork-base">
                        <rect className="pork-meat" x="150" y={TOP} width="60" height="40" rx="6" />
                        <rect className="pork-fat" x="150" y={TOP} width="60" height="11" rx="5" />
                    </g>
                    {SLICES.map(i => {
                        const x = BASE_RIGHT + (7 - i) * PITCH
                        const pivot: CSSProperties = { transformOrigin: `${x + PITCH}px ${FLOOR}px` }
                        return (
                            <g key={i} className={`pork-slice sl${i + 1}`} style={pivot}>
                                <rect className="pork-meat" x={x} y={TOP} width={PITCH + 0.6} height="40" />
                                <rect className="pork-fat" x={x} y={TOP} width={PITCH + 0.6} height="11" />
                                <path className="pork-grain" d={`M${x + 6} ${TOP + 18} V${FLOOR - 6} M${x + 15} ${TOP + 18} V${FLOOR - 6}`} />
                            </g>
                        )
                    })}

                    {/* one outline around the whole uncut loin; it shrinks each time the knife lands, so no seams show before a cut */}
                    <g className="pork-log">
                        <rect x="150" y={TOP} width={BASE_RIGHT - 150 + 8 * PITCH} height="40" rx="6" />
                        <path d={`M150 ${TOP + 11} H${BASE_RIGHT + 8 * PITCH}`} />
                    </g>
                </g>
            </svg>
        </div>
    )
}

// An empty beat in the poem: switches a scene on and holds the next line back for `settle` ms
function Beat({ mark, settle = 4500 }: { mark?: string; settle?: number }) {
    const [ref] = useLine<HTMLDivElement>(settle, mark)
    return <div ref={ref} className="beat" aria-hidden="true" />
}

/* ---------- the passage of time: a spinning clock, and the sun and moon crossing the horizon ---------- */

function TimeScene({ on }: { on: boolean }) {
    return (
        <div className={`timescene ${on ? 'on' : ''}`} aria-hidden="true">
            <svg className="sky" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice">
                <defs>
                    <clipPath id="skyClip">
                        <rect x="0" y="0" width="1200" height="560" />
                    </clipPath>
                    <mask id="moonMask">
                        <rect x="-40" y="-40" width="80" height="80" fill="#fff" />
                        <circle cx="12" cy="-6" r="22" fill="#000" />
                    </mask>
                </defs>

                <line className="horizon" x1="0" y1="560" x2="1200" y2="560" />

                {/* only the part above the horizon shows, so the sun and moon rise and set */}
                <g clipPath="url(#skyClip)">
                    <g className="orbit">
                        <g transform="translate(600 340)">
                            <g className="sun">
                                <circle r="34" />
                                {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
                                    <line key={a} x1="0" y1="-46" x2="0" y2="-64" transform={`rotate(${a})`} />
                                ))}
                            </g>
                        </g>
                        <g transform="translate(600 780)">
                            <circle className="moon" r="26" mask="url(#moonMask)" />
                        </g>
                    </g>
                </g>
            </svg>

            <svg className="clock" viewBox="-110 -110 220 220">
                <circle className="clock-face" r="100" />
                {Array.from({ length: 12 }, (_, i) => (
                    <line
                        key={i}
                        className="clock-tick"
                        x1="0"
                        y1="-88"
                        x2="0"
                        y2="-76"
                        transform={`rotate(${i * 30})`}
                    />
                ))}
                <line className="hand-h" x1="0" y1="0" x2="0" y2="-52" />
                <line className="hand-m" x1="0" y1="0" x2="0" y2="-78" />
                <circle className="clock-pin" r="5" />
            </svg>
        </div>
    )
}

/* ---------- a bottle spills water that turns to gasoline and catches fire ---------- */

type Pt = [number, number]

const FIRE_AT = 9 // seconds after the scene starts when the first flames appear

// the bottle, drawn lying along the x axis with its mouth at (0, 0)
const BOTTLE_D =
    'M0 -15 L-90 -15 C-120 -15 -135 -46 -165 -46 L-380 -46 Q-410 -46 -410 -16 L-410 16 Q-410 46 -380 46 L-165 46 C-135 46 -120 15 -90 15 L0 15 Z'

// trails of liquid running out of the puddle: four curve points each, relative to the puddle's center
const SPILL_TRAILS: [Pt, Pt, Pt, Pt][] = [
    [[150, -10], [250, -70], [340, 50], [470, -5]],
    [[110, -70], [170, -140], [260, -130], [330, -230]],
    [[120, 60], [200, 120], [280, 110], [360, 200]],
    [[-90, 75], [-150, 140], [-120, 210], [-220, 260]],
    [[-170, 10], [-260, 40], [-300, -30], [-440, 10]],
    [[10, 85], [-20, 170], [40, 230], [0, 330]],
]

// small droplets around the puddle: x, y, radius
const SPILL_DROPS: [number, number, number][] = [
    [-225, -70, 6], [235, -45, 5], [-195, 100, 4], [270, 90, 7], [60, -125, 4], [-70, -105, 5],
]

// where flames sit on the puddle itself, relative to its center
const PUDDLE_FLAMES: Pt[] = [[-110, -25], [-30, -45], [50, -20], [120, -35], [-70, 35], [20, 45], [100, 40]]

const bez = (a: Pt, b: Pt, c: Pt, d: Pt, t: number): Pt => {
    const u = 1 - t
    return [
        u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
        u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
    ]
}

// an organic puddle outline: a smooth closed curve through points at slightly different distances
function blobPath(cx: number, cy: number, r: number) {
    const n = 11
    const pts: Pt[] = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2
        const k = r * (0.6 + 0.55 * rand(i * 3 + 5))
        return [cx + Math.cos(a) * k * 1.35, cy + Math.sin(a) * k * 0.82] as Pt
    })
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
    for (let i = 0; i < n; i++) {
        const p0 = pts[(i + n - 1) % n]
        const p1 = pts[i]
        const p2 = pts[(i + 1) % n]
        const p3 = pts[(i + 2) % n]
        d +=
            `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ` +
            `${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ` +
            `${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
    }
    return d + 'Z'
}

// works out where everything goes for the current window size
function layoutSpill(w: number, h: number) {
    const s = Math.min(1.5, Math.max(0.5, Math.min(w / (w < h ? 560 : 1000), h / 620)))
    const mx = Math.max(16, w * 0.035) + 384 * s // the bottle's mouth, near the top-left corner
    const my = Math.max(14, h * 0.05) + 233 * s
    const cx = w * 0.5 // the middle of the puddle
    const cy = Math.max(h * 0.58, my + 120 * s)
    const ex = cx - 70 * s // where the stream lands, and where the puddle starts to spread
    const ey = cy - 65 * s
    const dx = ex - mx
    const dy = ey - my
    const f = (n: number) => n.toFixed(1)

    const stream =
        `M${f(mx)} ${f(my)} C${f(mx + dx * 0.12)} ${f(my + dy * 0.65)} ` +
        `${f(ex - dx * 0.1)} ${f(ey - dy * 0.35)} ${f(ex)} ${f(ey)}`

    const flames: { x: number; y: number; k: number; d: number }[] = []
    PUDDLE_FLAMES.forEach(([fx, fy], i) => {
        flames.push({
            x: cx + fx * s,
            y: cy + fy * s,
            k: s * (1.1 + rand(i + 40) * 0.7),
            d: FIRE_AT + rand(i + 60) * 0.6,
        })
    })

    const along = [0.25, 0.55, 0.85]
    const trails = SPILL_TRAILS.map((t, i) => {
        const [a, b, c, d] = t.map(p => [cx + p[0] * s, cy + p[1] * s] as Pt)
        const path = `M${f(a[0])} ${f(a[1])} C${f(b[0])} ${f(b[1])} ${f(c[0])} ${f(c[1])} ${f(d[0])} ${f(d[1])}`
        along.forEach((u, j) => {
            const [x, y] = bez(a, b, c, d, u)
            flames.push({
                x,
                y,
                k: s * (0.7 + rand(i * 7 + j + 80) * 0.5),
                d: FIRE_AT + 0.5 + u * 2.2 + rand(i + j) * 0.2, // farther along the trail, later it ignites
            })
        })
        return { path, delay: 2.6 + i * 0.3 }
    })

    const drops = SPILL_DROPS.map(([x, y, r], i) => ({ x: cx + x * s, y: cy + y * s, r: r * s, d: 3.3 + i * 0.25 }))

    return { s, mx, my, cx, cy, ex, ey, stream, trails, flames, drops, puddle: blobPath(cx, cy, 150 * s) }
}

function BileScene({ on }: { on: boolean }) {
    const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))

    useEffect(() => {
        const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight })
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
    }, [])

    const g = useMemo(() => layoutSpill(vp.w, vp.h), [vp.w, vp.h])

    return (
        <div className={`bilescene ${on ? 'on' : ''}`} aria-hidden="true">
            <svg viewBox={`0 0 ${vp.w} ${vp.h}`} preserveAspectRatio="none">
                <defs>
                    <clipPath id="spClip">
                        <path d={BOTTLE_D} />
                    </clipPath>
                    <linearGradient id="spFlame" x1="0" y1="1" x2="0" y2="0">
                        <stop offset="0" stopColor="#d92f10" />
                        <stop offset="0.55" stopColor="#f58a1f" />
                        <stop offset="1" stopColor="#ffd34d" />
                    </linearGradient>
                    <radialGradient id="spGlow">
                        <stop offset="0" stopColor="#ff9a2e" stopOpacity="0.55" />
                        <stop offset="1" stopColor="#ff9a2e" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="spSheen" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#ff8fd8" />
                        <stop offset="0.35" stopColor="#8ff0ff" />
                        <stop offset="0.7" stopColor="#fff08f" />
                        <stop offset="1" stopColor="#b8a0ff" />
                    </linearGradient>
                </defs>

                <ellipse className="sp-glow" cx={g.cx} cy={g.cy} rx={340 * g.s} ry={230 * g.s} fill="url(#spGlow)" />

                <path
                    className="sp-puddle"
                    d={g.puddle}
                    style={{ transformOrigin: `${g.ex.toFixed(1)}px ${g.ey.toFixed(1)}px` }}
                />
                <ellipse
                    className="sp-sheen"
                    cx={g.cx}
                    cy={g.cy}
                    rx={110 * g.s}
                    ry={44 * g.s}
                    transform={`rotate(-8 ${g.cx} ${g.cy})`}
                    fill="url(#spSheen)"
                />

                {g.drops.map((p, i) => (
                    <circle
                        key={i}
                        className="sp-drop"
                        cx={p.x}
                        cy={p.y}
                        r={p.r}
                        style={{ '--d': `${p.d}s` } as CSSProperties}
                    />
                ))}

                {g.trails.map((t, i) => (
                    <path
                        key={i}
                        className="sp-trail"
                        pathLength={1}
                        d={t.path}
                        style={{ '--d': `${t.delay}s`, strokeWidth: 9 * g.s } as CSSProperties}
                    />
                ))}

                <path className="sp-stream" pathLength={1} d={g.stream} style={{ strokeWidth: 12 * g.s }} />

                {/* the bottle pivots on its mouth as it tips */}
                <g transform={`translate(${g.mx.toFixed(1)} ${g.my.toFixed(1)}) scale(${g.s.toFixed(3)})`}>
                    <g className="sp-tilt">
                        <path className="sp-shadow" d={BOTTLE_D} transform="translate(10 14)" />
                        <path className="sp-glass" d={BOTTLE_D} />
                        <g clipPath="url(#spClip)">
                            <rect className="sp-water" x="-404" y="-44" width="402" height="88" />
                        </g>
                        <path className="sp-outline" d={BOTTLE_D} />
                        <rect className="sp-lip" x="-22" y="-19" width="22" height="38" rx="5" />
                        <path className="sp-glint" d="M-170 -30 H-370" />
                    </g>
                </g>

                {g.flames.map((fl, i) => (
                    <g key={i} transform={`translate(${fl.x.toFixed(1)} ${fl.y.toFixed(1)}) scale(${fl.k.toFixed(2)})`}>
                        <g className="sp-fw" style={{ '--d': `${fl.d.toFixed(2)}s` } as CSSProperties}>
                            <path
                                className="sp-flame"
                                fill="url(#spFlame)"
                                d="M0 0 C-15 -6 -17 -26 -5 -46 C-3 -35 3 -32 6 -41 C17 -26 16 -8 0 0 Z"
                            />
                        </g>
                    </g>
                ))}
            </svg>
        </div>
    )
}

/* ---------- village, oil, waves ---------- */

function Hut({ x, y, scale }: { x: number; y: number; scale: number }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`}>
            <g className="hut">
                <polygon points="-8,-44 35,-86 78,-44" />
                <rect x="0" y="-44" width="70" height="44" />
                <rect x="24" y="-26" width="22" height="26" />
                <line x1="8" y1="-52" x2="35" y2="-78" />
                <line x1="62" y1="-52" x2="35" y2="-78" />
            </g>
        </g>
    )
}

function WaveSvg() {
    return (
        <svg viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 70 C100 10 200 10 300 70 S500 130 600 70 C700 10 800 10 900 70 S1100 130 1200 70 V120 H0 Z" />
        </svg>
    )
}

function PumpJack({ x, sc, delay }: { x: string; sc: number; delay: number }) {
    return (
        <svg
            className="rig"
            viewBox="0 0 140 110"
            style={{ '--x': x, '--sc': sc, '--rd': `${delay}s` } as CSSProperties}
        >
            <rect x="30" y="100" width="80" height="8" rx="2" />
            <polygon points="58,100 82,100 70,46" />
            <g className="jack-beam">
                <rect x="14" y="42" width="112" height="8" rx="3" />
                <path d="M14 36 Q2 36 4 52 L20 56 Z" />
                <rect x="108" y="46" width="20" height="22" rx="3" />
            </g>
            <line className="jack-rod" x1="9" y1="52" x2="9" y2="100" strokeWidth="3" />
        </svg>
    )
}

const BUBBLES = [
    { l: 6, s: 16, d: 0, t: 3.4 }, { l: 15, s: 10, d: 1.2, t: 2.8 }, { l: 24, s: 22, d: 2.1, t: 4 },
    { l: 33, s: 12, d: 0.6, t: 3 }, { l: 42, s: 18, d: 1.8, t: 3.6 }, { l: 51, s: 9, d: 2.6, t: 2.6 },
    { l: 60, s: 24, d: 0.3, t: 4.2 }, { l: 69, s: 13, d: 1.5, t: 3.1 }, { l: 78, s: 19, d: 2.4, t: 3.8 },
    { l: 87, s: 11, d: 0.9, t: 2.9 }, { l: 94, s: 15, d: 1.9, t: 3.5 },
]

// "and on" streaking past in the background
const FLY = [
    { top: 6, size: 9, t: 3.2, d: 0, o: 0.07 },
    { top: 22, size: 5, t: 2.4, d: 0.5, o: 0.1 },
    { top: 38, size: 12, t: 3.8, d: 1.1, o: 0.06 },
    { top: 55, size: 6, t: 2.6, d: 0.2, o: 0.1 },
    { top: 68, size: 10, t: 3.4, d: 1.6, o: 0.07 },
    { top: 82, size: 4.5, t: 2.2, d: 0.8, o: 0.12 },
    { top: 14, size: 4, t: 2.0, d: 1.9, o: 0.1 },
    { top: 47, size: 7.5, t: 3.0, d: 2.3, o: 0.08 },
]

function Backdrop({ marks }: { marks: string[] }) {
    const current = [...ORDER].reverse().find(m => marks.includes(m)) ?? 'none'

    const villageOn = current === 'village' || current === 'blood' || current === 'petals'
    const mode: Mode = current === 'blood' ? 'blood' : current === 'petals' ? 'petals' : 'off'
    const pillsOn = current === 'pills' || current === 'racing'
    const racingOn = current === 'racing'
    const planeOn = current === 'plane'
    const knifeOn = current === 'foreign'
    const timeOn = current === 'time'
    const bileOn = current === 'sick'
    const oilOn = current === 'college' || current === 'rigs'
    const rigsOn = current === 'rigs'
    const tideState = current === 'bile' ? 'full' : current === 'ocean' ? 'ocean' : ''
    const personOn = current === 'plague' || current === 'cough' || current === 'jewels' || current === 'splat'
    const coughMode: CoughMode =
        current === 'cough' ? 'clear' : current === 'jewels' ? 'red' : current === 'splat' ? 'splat' : 'off'

    return (
        <>
            {/* sits behind the text */}
            <div className="back-layer" aria-hidden="true">
                <svg
                    className={`village ${villageOn ? 'on' : ''}`}
                    viewBox="0 0 1200 800"
                    preserveAspectRatio="xMidYMid slice"
                >
                    <path
                        className="river"
                        pathLength={1}
                        d="M640 -40 C640 120 520 160 560 320 C600 470 760 470 740 620 C725 740 620 760 650 860"
                    />
                    <Hut x={435} y={356} scale={1} />
                    <Hut x={775} y={655} scale={0.75} />
                </svg>
                <Particles mode={mode} />
                <PillScene on={pillsOn} />
                <PlaneScene on={planeOn} />
                <KnifeScene on={knifeOn} />
                <TimeScene on={timeOn} />
                <BileScene on={bileOn} />

                <div className={`flyby ${racingOn ? 'on' : ''}`}>
                    {FLY.map((f, i) => (
                        <span
                            key={i}
                            className="fly"
                            style={{
                                '--top': `${f.top}%`,
                                '--fs': `${f.size}rem`,
                                '--ft': `${f.t}s`,
                                '--fd': `${f.d}s`,
                                '--fo': f.o,
                            } as CSSProperties}
                        >
                            and on
                        </span>
                    ))}
                </div>

                <CoughScene on={personOn} mode={coughMode} />
            </div>

            {/* sits over the text and inverts whatever it covers */}
            <div className="ink-layer" aria-hidden="true">
                <div className={`oil ${oilOn ? 'on' : ''}`}>
                    {BUBBLES.map((b, i) => (
                        <span
                            key={i}
                            className="bub"
                            style={{
                                left: `${b.l}%`,
                                '--s': `${b.s}px`,
                                '--d': `${b.d}s`,
                                '--t': `${b.t}s`,
                            } as CSSProperties}
                        />
                    ))}
                </div>

                <div className={`rigs ${rigsOn ? 'on' : ''}`}>
                    <PumpJack x="14%" sc={0.9} delay={0.2} />
                    <PumpJack x="46%" sc={1.3} delay={0.6} />
                    <PumpJack x="78%" sc={0.8} delay={1} />
                </div>

                <div className={`tide ${tideState}`}>
                    <div className="tide-body" />
                    <div className="swell s1"><WaveSvg /></div>
                    <div className="swell s2"><WaveSvg /></div>
                    <div className="swell s3"><WaveSvg /></div>
                </div>
            </div>
        </>
    )
}

/* =====================================================
   Special sections
   ===================================================== */

const EPIGRAPH: string[] = [
    // paste the epigraph lines here, one per entry, for example:
    // 'first line',
    // 'second line',
    'But as a, a reminder',
    'Ready when you find her',
    'I repress the iridescence of a fire',
    'And won\'t you mind him?',
    'Steady when you find him',
    'I confess the incandescence of a dying light',
    'Oh-oh, oh-oh',
    'Consume me through the night',
]
const EPIGRAPH_SOURCE = 'Gus Dapperton, "Post Humorous"'

function Title() {
    const [seen, setSeen] = useState(false)

    useEffect(() => {
        const t = window.setTimeout(() => setSeen(true), 150)
        return () => window.clearTimeout(t)
    }, [])

    return (
        <header className="poem-title">
            <h1 className={`fade-in ${seen ? 'seen' : ''}`}>post humorous</h1>
            <p className="poem-by">Man Truong</p>
            {EPIGRAPH.length > 0 && (
                <blockquote className="epigraph">
                    {EPIGRAPH.map((line, i) => (
                        <p key={i}>{line}</p>
                    ))}
                    <cite>{EPIGRAPH_SOURCE}</cite>
                </blockquote>
            )}
            <span className="scroll-hint">scroll ↓</span>
        </header>
    )
}

// "i was sleepless, neurons firing without end,": a quick thin blip darts between "neurons" and "end,"
function Neurons() {
    const [lineRef, seen] = useLine<HTMLParagraphElement>(900)
    const seenRef = useRef(false)
    const svgRef = useRef<SVGSVGElement>(null)
    const boltRef = useRef<SVGPathElement>(null)
    const glowRef = useRef<SVGPathElement>(null)

    useEffect(() => {
        seenRef.current = seen
    }, [seen])

    useEffect(() => {
        const wrap = lineRef.current
        const svg = svgRef.current
        const bolt = boltRef.current
        const glow = glowRef.current
        if (!wrap || !svg || !bolt || !glow) return
        const letters = Array.from(wrap.querySelectorAll<HTMLElement>('.nl'))
        const fromEl = Array.from(wrap.querySelectorAll<HTMLElement>('.n-a .nl')).pop() // last letter of "neurons"
        const toEl = wrap.querySelector<HTMLElement>('.n-b .nl') // first letter of "end,"
        if (!fromEl || !toEl) return

        if (reducedMotion()) {
            letters.forEach(l => { l.style.opacity = '1' })
            return
        }

        const PERIOD = 2800 // one full cycle
        const DART = 360 // how long one quick pass takes
        const RETURN_AT = 1500 // when the pass back begins
        const TAIL = 80 // length of the blip, in px
        const smooth = (v: number) => v * v * (3 - 2 * v)

        const lit = letters.map(() => 0)
        let cx: number[] = []
        let ax = 0
        let bx = 0
        let onScreen = false
        let raf = 0
        let t0 = 0
        let last = 0
        let jitterAt = 0
        let offsets: number[] = []

        const measure = () => {
            cx = letters.map(l => {
                const r = l.getBoundingClientRect()
                return r.left + r.width / 2
            })
            const a = fromEl.getBoundingClientRect()
            const b = toEl.getBoundingClientRect()
            ax = a.left + a.width / 2
            bx = b.left + b.width / 2
        }

        const frame = (now: number) => {
            raf = requestAnimationFrame(frame)
            if (!seenRef.current || !onScreen) {
                svg.style.opacity = '0'
                return
            }
            if (!t0) {
                t0 = now
                last = now
            }
            if (cx.length !== letters.length) measure()

            const dt = Math.min(0.05, (now - last) / 1000)
            last = now

            const c = (now - t0) % PERIOD
            let u = -1
            let forward = true
            if (c < DART) {
                u = c / DART
            } else if (c >= RETURN_AT && c < RETURN_AT + DART) {
                u = (c - RETURN_AT) / DART
                forward = false
            }

            let hx = ax
            if (u >= 0) {
                const from = forward ? ax : bx
                const to = forward ? bx : ax
                hx = lerp(from, to, smooth(u))
                const tail = Math.min(TAIL, Math.abs(bx - ax) * 0.6)
                const tx = forward ? Math.max(from, hx - tail) : Math.min(from, hx + tail)

                const rect = wrap.getBoundingClientRect()
                const y = rect.top + rect.height / 2

                if (now - jitterAt > 45) {
                    jitterAt = now
                    offsets = Array.from({ length: 40 }, () => Math.random() - 0.5)
                }

                const n = Math.max(2, Math.min(30, Math.round(Math.abs(hx - tx) / 9)))
                let d = ''
                for (let k = 0; k <= n; k++) {
                    const x = lerp(tx, hx, k / n)
                    const yy = y + (k === 0 || k === n ? 0 : offsets[k] * 7)
                    d += `${k ? 'L' : 'M'}${x.toFixed(1)} ${yy.toFixed(1)} `
                }
                bolt.setAttribute('d', d)
                glow.setAttribute('d', d)
                svg.style.opacity = '1'
            } else {
                svg.style.opacity = '0'
            }

            letters.forEach((l, i) => {
                const near = u >= 0 ? Math.max(0, 1 - Math.abs(hx - cx[i]) / 34) : 0
                lit[i] = Math.max(near, lit[i] - dt * 3)
                const v = lit[i]
                l.style.textShadow = v > 0.03
                    ? `0 0 ${3 * v}px rgba(150,215,255,${v}), 0 0 ${12 * v}px rgba(47,155,255,${0.9 * v})`
                    : 'none'
            })
        }

        const observer = new IntersectionObserver(([entry]) => {
            onScreen = entry.isIntersecting
            if (onScreen) measure()
        })
        observer.observe(wrap)

        window.addEventListener('resize', measure)
        document.fonts.ready.then(measure)
        raf = requestAnimationFrame(frame)

        return () => {
            cancelAnimationFrame(raf)
            observer.disconnect()
            window.removeEventListener('resize', measure)
        }
    }, [lineRef])

    return (
        <>
            <p ref={lineRef} className={`pl neurons ${seen ? 'seen' : ''}`}>
                <span><NLetters text="i was sleepless," /></span>
                <span className="n-a"><NLetters text="neurons" /></span>
                <span className="xs"><NLetters text="firing" /></span>
                <span className="xxs"><NLetters text="without" /></span>
                <span className="n-b"><NLetters text="end," /></span>
            </p>
            <svg ref={svgRef} className="zap" aria-hidden="true">
                <path ref={glowRef} className="zap-glow" />
                <path ref={boltRef} className="zap-bolt" />
            </svg>
        </>
    )
}

function Ocean() {
    const setMark = useContext(MarkContext)
    const ref = useStickyProgress<HTMLElement>(p => setMark('ocean', p > 0.02))

    return (
        <section className="ocean" ref={ref}>
            <div className="ocean-stage">
                <div className="ocean-wrap">
                    <p className="ocean-line">
                        <span className="o1"><Bob text="till it became" start={0} /></span>{' '}
                        <span className="stack">
                            <span className="swim">
                                <Bob text="i had" start={3} same />
                                <Bob text="forgotten how" start={4} same />
                                <Bob text="to swim." start={5} same />
                            </span>
                            <span className="under">
                                <span className="o2"><Bob text="an unnavigable" start={3} /></span>{' '}
                                <span className="o3"><Bob text="ocean," start={5} /></span>
                            </span>
                        </span>{' '}
                        <span className="o4"><Bob text="and" start={6} /></span>
                    </p>
                </div>
            </div>
        </section>
    )
}

/* =====================================================
   The poem
   ===================================================== */

export default function Poem() {
    useScrollSpeed()

    const [marks, setMarks] = useState<string[]>([])
    const [lines, setLines] = useState<Record<number, LineState>>({})
    const counter = useRef(0)

    const setMark = useCallback((mark: string, on: boolean) => {
        setMarks(prev => {
            const has = prev.includes(mark)
            if (on === has) return prev
            return on ? [...prev, mark] : prev.filter(m => m !== mark)
        })
    }, [])

    const report = useCallback((id: number, patch: Partial<LineState>) => {
        setLines(prev => {
            const cur: LineState | undefined = prev[id]
            const base: LineState = cur ?? { reached: false, above: false, settled: false }
            const next: LineState = { ...base, ...patch }
            if (
                cur &&
                cur.reached === next.reached &&
                cur.above === next.above &&
                cur.settled === next.settled
            ) {
                return prev
            }
            return { ...prev, [id]: next }
        })
    }, [])

    const forget = useCallback((id: number) => {
        setLines(prev => {
            if (!(id in prev)) return prev
            const copy = { ...prev }
            delete copy[id]
            return copy
        })
    }, [])

    const nextId = useCallback(() => counter.current++, [])

    // A line is shown once it has reached the reveal line AND every earlier line is done
    const seenIds = useMemo(() => {
        const out = new Set<number>()
        let prevDone = true
        const ids = Object.keys(lines).map(Number).sort((a, b) => a - b)
        for (const id of ids) {
            const s = lines[id]
            const seen = s.reached && (s.above || prevDone)
            if (seen) out.add(id)
            if (!(s.above || (seen && s.settled))) prevDone = false
        }
        return out
    }, [lines])

    const seq = useMemo<Seq>(
        () => ({ seen: seenIds, report, forget, nextId }),
        [seenIds, report, forget, nextId]
    )

    return (
        <MarkContext.Provider value={setMark}>
            <SeqContext.Provider value={seq}>
                <div className="poem-root">
                    <Backdrop marks={marks} />

                    <main className="poem-page">
                        <Link
                            to="/writing"
                            className="back-button"
                            style={{ display: 'inline-block', textDecoration: 'none' }}
                        >
                            ← Back to Writing
                        </Link>

                        <Title />

                        <section className="stanza">
                            <Line mark="village">i was born sick,</Line>
                            <Line>in a small village on the banks of the perfume river.</Line>
                            <Line>it festered in my mother and my mother's mother.</Line>
                            <Line className="sever" settle={3300}>
                                <span className="sv-pad" />
                                <span className="sv-a">and when the umbilical</span>
                                <span className="sv-gap" />
                                <span className="sv-b">cord was severed,</span>
                                <span className="sv-pad" />
                            </Line>
                            <Line className="r" mark="blood">sanguine blood spilt upon the ground.</Line>

                            <Line
                                className="scatter petal"
                                settle={1600}
                                style={petal('-16%', '-8deg', '-2deg', '6.4s', '-1s')}
                            >
                                <span className="petal-in"><Letters text="its drops splattered" /></span>
                            </Line>
                            <Line
                                className="petal"
                                mark="petals"
                                settle={1600}
                                style={petal('4%', '6deg', '1.5deg', '7.2s', '-3s')}
                            >
                                <span className="petal-in">like petals on the river</span>
                            </Line>
                            <Line
                                className="petal"
                                settle={1600}
                                style={petal('20%', '-5deg', '-1deg', '5.8s', '-2s')}
                            >
                                <span className="petal-in">from flowers</span>
                            </Line>
                            <Line
                                className="petal"
                                settle={1600}
                                style={petal('-4%', '7deg', '2deg', '6.9s', '-4s')}
                            >
                                <span className="petal-in">blooming in the spring.</span>
                            </Line>
                            <Line
                                className="petal"
                                settle={1600}
                                style={petal('-20%', '-6deg', '-1.5deg', '7.6s', '-5s')}
                            >
                                <span className="petal-in">for which it got its name.</span>
                            </Line>
                        </section>

                        <section className="stanza">
                            <DriftBlock
                                mark="plane"
                                lines={[
                                    "i wasn't there for long,",
                                    "in the summer of '02,",
                                    "we left the wetland,",
                                    "letting the hot, humid miasma",
                                    "carry us downwind",
                                    "across an ocean",
                                    "dropping us in the hot, dry climate,",
                                    "of northern california.",
                                ]}
                            />
                        </section>

                        <section className="stanza">
                            <Line mark="foreign">in this foreign land, we had little to eat,</Line>
                            <Line>so my mom would cut pieces from her</Line>
                            <Line className="flesh" settle={2700}><Chop text="flesh" /></Line>
                            <Line>making sure no mouths went unfed.</Line>
                            <Line>but we did not eat for free,</Line>
                            <Line>as the body keeps the score.</Line>
                        </section>

                        <Beat mark="time" settle={4500} />

                        <section className="stanza">
                            <Line mark="college">i left for college one scorching summer.</Line>
                            <Line settle={3900}>so hot that black boiling asphalt, <MeltLetters text="melted" /></Line>
                            <Line mark="rigs">returning to the oil fields of which it came from.</Line>
                            <Line>that red fired brick, sat bathing in the sun,</Line>
                            <Line>like clay, molded by hands before me.</Line>
                        </section>

                        <section className="stanza">
                            <Line mark="sick">the weekend before my first day, i fell sick.</Line>
                            <Line>my body caught aflame, stomach churning.</Line>
                            <Line>something inside me was begging to be let out,</Line>
                            <Line settle={3200}>
                                until it was no longer <span className="asking">asking.</span>
                            </Line>
                        </section>

                        <section className="stanza">
                            <Line className="r" settle={1200}><Crack text="my lips cracked and bled, mouth dry," /></Line>
                            <Line className="r"><span className="flip">i was delirious,</span></Line>
                            <Line className="r">in search of water.</Line>
                            <Line className="r">but with every sip every swallow, my body rejected it.</Line>
                            <Line className="r">yellow ochre bile leaving acrid trails of flames as it escaped:</Line>
                            <Line className="r">an evolutionary survival mechanism becoming</Line>
                            <Line className="r" settle={1800}><span className="g1">my own undoing.</span></Line>
                        </section>

                        <section className="stanza">
                            <Line className="r" mark="pills">i was 18 when i started antidepressants.</Line>
                            <Neurons />
                            <Line className="r race" mark="racing" settle={1500}>
                                <Words text="thoughts racing on, and on, and on, and on." />
                            </Line>
                        </section>

                        <section className="stanza">
                            <Line className="r" mark="bandaid">a band-aid fix on a more pressing issue,</Line>
                            <Line className="r">conveniently left out of <span className="vanish">sight</span>.</Line>
                            <Line className="r sm" settle={3300}>
                                <Dominoes text="but every night when my walls came down," />
                            </Line>
                            <Line className="r rise" mark="bile" settle={2400}>
                                <span className="bile">black bile rose up from beneath,</span>
                            </Line>
                        </section>

                        <Ocean />

                        <section className="stanza">
                            <Line mark="wake" settle={1800}>when i woke, <span className="g1">wake up.</span></Line>
                            <Line settle={1800}>i don't know if i'm awake. <span className="g2">wake up.</span></Line>
                            <Line>i think i'm in a nightmare.</Line>
                            <Line settle={1800}><span className="g3">please wake up.</span></Line>
                        </section>

                        <section className="stanza last">
                            <Line mark="plague">a plague took the world,</Line>
                            <Line>and people began drowning,</Line>
                            <Line mark="cough">with heads above water, coughing out</Line>
                            <Line settle={1800}>what was supposed to be <span className="g1">translucent phlegm,</span></Line>
                            <Line mark="jewels">only to find jewels of blood</Line>
                            <Line className="r drip" mark="splat" settle={2700}>
                                <Letters text="spilt upon the ground." />
                            </Line>
                        </section>
                    </main>
                </div>
            </SeqContext.Provider>
        </MarkContext.Provider>
    )
}