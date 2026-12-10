import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom' // link back

/* ---------- helpers ---------- */

// Adds "seen" once the element scrolls into view
function useInView<T extends HTMLElement>(threshold = 0.35) {
    const ref = useRef<T>(null)
    const [seen, setSeen] = useState(false)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setSeen(true)
                    observer.disconnect()
                }
            },
            { threshold }
        )
        observer.observe(el)
        return () => observer.disconnect()
    }, [threshold])

    return [ref, seen] as const
}

// Writes scroll progress (0 to 1) through a tall section into a CSS variable
function useStickyProgress<T extends HTMLElement>() {
    const ref = useRef<T>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        let raf = 0

        const update = () => {
            const { top, height } = el.getBoundingClientRect()
            const travel = Math.max(1, height - window.innerHeight)
            const p = Math.min(1, Math.max(0, -top / travel))
            el.style.setProperty('--p', p.toFixed(3))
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

// Deterministic pseudo-random so letters scatter the same way every time
const rand = (n: number) => {
    const x = Math.sin(n * 127.1) * 43758.5453
    return x - Math.floor(x)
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

function Line({ children, className = '', delay = 0 }: {
    children: ReactNode
    className?: string
    delay?: number
}) {
    const [ref, seen] = useInView<HTMLParagraphElement>()
    return (
        <p
            ref={ref}
            className={`pl ${className} ${seen ? 'seen' : ''}`}
            style={{ '--d': `${delay}ms` } as CSSProperties}
        >
            {children}
        </p>
    )
}

/* ---------- special sections ---------- */

function Title() {
    const [ref, seen] = useInView<HTMLHeadingElement>(0.1)
    return (
        <header className="poem-title">
            <h1 ref={ref} className={`scatter ${seen ? 'seen' : ''}`}>
                <Letters text="post humorous" />
            </h1>
            <p className="poem-by">Man Truong</p>
            <span className="scroll-hint">scroll ↓</span>
        </header>
    )
}

function Ocean() {
    const ref = useStickyProgress<HTMLElement>()
    return (
        <section className="ocean" ref={ref}>
            <div className="ocean-stage">
                <div className="water" />
                <div className="ocean-wrap">
                    <p className="swim">i had forgotten how to swim.</p>
                    <p className="ocean-line">
                        <span className="o1">till it became</span>{' '}
                        <span className="o2">an unnavigable</span>{' '}
                        <span className="o3">ocean,</span>{' '}
                        <span className="o4">and</span>
                    </p>
                </div>
            </div>
        </section>
    )
}

/* ---------- the poem ---------- */

export default function Poem() {
    return (
        <main className="poem-page">
            <Link to="/writing" className="back-button" style={{ display: 'inline-block', textDecoration: 'none' }}>
                ← Back to Writing
            </Link>
            <Title />

            <section className="stanza">
                <Line>i wasn't there for long,</Line>
                <Line>in the summer of '02,</Line>
                <Line>we left the wetland,</Line>
                <Line className="drift">letting the hot, humid miasma</Line>
                <Line className="drift" delay={200}>carry us downwind</Line>
                <Line className="drift" delay={400}>across an ocean</Line>
                <Line>dropping us in the hot, dry climate,</Line>
                <Line>of northern california.</Line>
            </section>

            <section className="stanza">
                <Line>i was born sick,</Line>
                <Line>in a small village on the banks of the perfume river.</Line>
                <Line>it festered in my mother and my mother's mother.</Line>
                <Line>and when the umbilical cord was severed,</Line>
                <Line>sanguine blood spilt upon the ground.</Line>
                <Line className="scatter"><Letters text="its drops splattered" /></Line>
                <Line className="drift">like petals on the river</Line>
                <Line className="indent">from flowers</Line>
                <Line>blooming in the spring.</Line>
                <Line>for which it got its name.</Line>
            </section>

            <section className="stanza">
                <Line>in this foreign land, we had little to eat,</Line>
                <Line>so my mom would cut pieces from her</Line>
                <Line className="flesh">flesh</Line>
                <Line>making sure no mouths went unfed.</Line>
                <Line>but we did not eat for free,</Line>
                <Line>as the body keeps the score.</Line>
            </section>

            <section className="stanza">
                <Line>i left for college one scorching summer.</Line>
                <Line>so hot that black boiling asphalt, <span className="melt">melted</span></Line>
                <Line>returning to the oil fields of which it came from.</Line>
                <Line>that red fired brick, sat bathing in the sun,</Line>
                <Line>like clay, molded by hands before me.</Line>
            </section>

            <section className="stanza">
                <Line>the weekend before my first day, i fell sick.</Line>
                <Line>my body caught aflame, stomach churning.</Line>
                <Line>something inside me was begging to be let out,</Line>
                <Line>until it was no longer</Line>
                <Line className="asking">asking.</Line>
            </section>

            <section className="stanza">
                <Line className="lips">
                    <span className="lips-a">my lips</span>
                    <span className="lips-b">cracked and bled, mouth dry,</span>
                </Line>
                <Line className="r"><span className="flip">i was delirious,</span></Line>
                <Line className="r">in search of water.</Line>
                <Line className="r">but with every sip every swallow, my body rejected it.</Line>
                <Line className="r">yellow ochre bile leaving acrid trails of flames as it escaped:</Line>
                <Line className="r">an evolutionary survival mechanism becoming</Line>
                <Line className="r" delay={400}><span className="g1">my own undoing.</span></Line>
            </section>

            <section className="stanza">
                <Line className="r">i was 18 when i started antidepressants.</Line>
                <Line className="spread">
                    <span>i was sleepless, neurons</span>
                    <span className="xs flicker">firing</span>
                    <span className="xxs flicker">without</span>
                    <span>end,</span>
                </Line>
                <Line className="r race">
                    <Words text="thoughts racing on, and on, and on, and on." />
                </Line>
            </section>

            <section className="stanza">
                <Line className="r">a band-aid fix on a more pressing issue,</Line>
                <Line className="r">conveniently left out of <span className="blank" />.</Line>
                <Line className="r sm">but every night when my walls came down,</Line>
                <Line className="r rise"><span className="bile">black bile rose up from beneath,</span></Line>
            </section>

            <Ocean />

            <section className="stanza">
                <Line>when i woke, <span className="g1">wake up.</span></Line>
                <Line delay={300}>i don't know if i'm awake. <span className="g2">wake up.</span></Line>
                <Line delay={600}>i think i'm in a nightmare.</Line>
                <Line delay={900}><span className="g3">please wake up.</span></Line>
            </section>

            <section className="stanza last">
                <Line>a plague took the world,</Line>
                <Line>and people began drowning,</Line>
                <Line>with heads above water, coughing out</Line>
                <Line>what was supposed to be <span className="g1">translucent phlegm,</span></Line>
                <Line>only to find jewels of blood</Line>
                <Line className="r drip"><Letters text="spilt upon the ground." /></Line>
            </section>
        </main>
    )
}