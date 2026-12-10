export interface Essay {
    title: string
    date: string
    slug: string
    excerpt: string
    category: string
    image?: string
    imageCaption?: string
    href?: string
}

export const essays: Essay[] = [
    {
        title: "Grief, tangerines and the Moon — lessons on mortality",
        date: "2023-01-23",
        slug: "grief-tangerines-moon",
        excerpt: "Lunar New Year is a celebration of good luck. But just how much can you rely on luck?",
        category: "Lessons Learned",
        image: "/writing-images/dt-grief.jpeg",
        imageCaption: "Art by Daniel Chung | Daily Trojan"
    },
    {
        title: "Ojalá — Hopefully",
        date: "2023-02-10",
        slug: "ojala-hopefully",
        excerpt: "Ojalá esté bien — Descanse en paz. I hope you are well — Rest in peace. ",
        category: "Lessons Learned"
    },
    {
        title: "Past, present and future — Different lives",
        date: "2023-03-03",
        slug: "past-present-future",
        excerpt: "If you could turn back time, would you? If so, what would you do differently?",
        category: "Lessons Learned",
        image: "",
        imageCaption: "Art by Viviana Ruiz | Daily Trojan"
    },
    {
        title: "post humorous",
        date: "2026-10-29",
        slug: "post-humorous",
        excerpt: "A poem about what we inherit from those before us. Scroll to read it.",
        category: "Poetry",
        href: "/poem"
    }
]