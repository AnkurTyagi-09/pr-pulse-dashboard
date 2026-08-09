import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

type Category = 'All' | 'Getting Started' | 'Monitoring' | 'Creative Lab' | 'Account'

type HelpArticle = {
  title: string
  description: string
  icon: string
  category: Exclude<Category, 'All'>
  to?: string
}

const categories: Category[] = ['All', 'Getting Started', 'Monitoring', 'Creative Lab', 'Account']

const helpArticles: HelpArticle[] = [
  {
    title: 'Create your first project',
    description: 'Define the client, competitor, sector, or issue you want PR Pulse to monitor.',
    icon: 'folder_shared',
    category: 'Getting Started',
    to: '/projects',
  },
  {
    title: 'Connect RSS and Atom sources',
    description: 'Add trusted publications and feeds, then check whether each source is active and syncing.',
    icon: 'rss_feed',
    category: 'Monitoring',
    to: '/feeds',
  },
  {
    title: 'Understand the Signal Feed',
    description: 'Review matched coverage, relevance tags, source details, and the opportunity workspace.',
    icon: 'monitoring',
    category: 'Monitoring',
    to: '/',
  },
  {
    title: 'Generate PR directions',
    description: 'Use a selected signal, audience, objective, spokesperson, and proof points in Creative Lab.',
    icon: 'auto_awesome',
    category: 'Creative Lab',
    to: '/creative-lab',
  },
  {
    title: 'Manage saved assets',
    description: 'Find bookmarked stories, opportunities, and PR directions in one review queue.',
    icon: 'bookmark',
    category: 'Getting Started',
    to: '/saved',
  },
  {
    title: 'Adjust monitoring settings',
    description: 'Change the default date range, relevance threshold, feed refresh, and AI classification.',
    icon: 'tune',
    category: 'Account',
    to: '/settings',
  },
]

const faqs = [
  {
    question: 'How does news enter PR Pulse?',
    answer:
      'PR Pulse uses the RSS and Atom sources connected in Feeds & Sources. New items are compared with active project keywords and grouped into relevant signals for review.',
    category: 'Monitoring' as const,
  },
  {
    question: 'Why is my project showing no signals?',
    answer:
      'Confirm that at least one source is active, the feed URL is valid, the project has useful keywords, the selected date range includes recent coverage, and the relevance threshold is not too high.',
    category: 'Monitoring' as const,
  },
  {
    question: 'What should I add before generating a PR direction?',
    answer:
      'Select a relevant signal and add a clear communication objective, target audience, spokesperson, and credible proof points. More specific inputs produce more useful strategic directions.',
    category: 'Creative Lab' as const,
  },
  {
    question: 'Does PR Pulse publish anything automatically?',
    answer:
      'No. PR Pulse helps identify opportunities and develop starting directions. A user should verify the facts, tone, and recommendation before anything is shared or published.',
    category: 'Creative Lab' as const,
  },
  {
    question: 'What can I save?',
    answer:
      'You can save stories, opportunity analyses, and PR directions. Saved Assets keeps them together for later review, notes, copying, or archiving.',
    category: 'Getting Started' as const,
  },
  {
    question: 'How should protected PR data be secured?',
    answer:
      'Protected routes and APIs should verify the signed-in user and workspace permissions on the server. Frontend route hiding alone is not sufficient to protect project or monitoring data.',
    category: 'Account' as const,
  },
]

const troubleshooting = [
  {
    title: 'A feed is not syncing',
    icon: 'sync_problem',
    steps: [
      'Open Feeds & Sources.',
      'Check that the source is active.',
      'Validate the RSS, Atom, or XML endpoint.',
      'Retry with a direct feed URL instead of a publication homepage.',
    ],
  },
  {
    title: 'Signal results are too broad',
    icon: 'filter_alt',
    steps: [
      'Add more specific project keywords.',
      'Remove generic terms.',
      'Increase the relevance threshold.',
      'Use project-specific sources where possible.',
    ],
  },
  {
    title: 'A PR direction feels generic',
    icon: 'psychology',
    steps: [
      'Choose one strong signal.',
      'Define the intended audience.',
      'Add verified proof points.',
      'Name the spokesperson and desired outcome.',
    ],
  },
]

export default function HelpSupport() {
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<Category>('All')
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const normalisedQuery = query.trim().toLowerCase()

  const filteredArticles = useMemo(
    () =>
      helpArticles.filter((article) => {
        const categoryMatches = activeCategory === 'All' || article.category === activeCategory
        const queryMatches =
          !normalisedQuery ||
          article.title.toLowerCase().includes(normalisedQuery) ||
          article.description.toLowerCase().includes(normalisedQuery)

        return categoryMatches && queryMatches
      }),
    [activeCategory, normalisedQuery],
  )

  const filteredFaqs = useMemo(
    () =>
      faqs.filter((faq) => {
        const categoryMatches = activeCategory === 'All' || faq.category === activeCategory
        const queryMatches =
          !normalisedQuery ||
          faq.question.toLowerCase().includes(normalisedQuery) ||
          faq.answer.toLowerCase().includes(normalisedQuery)

        return categoryMatches && queryMatches
      }),
    [activeCategory, normalisedQuery],
  )

  return (
    <div className="min-w-0 px-4 py-6 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-8 lg:px-10 lg:py-10">
      <div className="mx-auto w-full max-w-[1200px]">
        <section className="overflow-hidden rounded-2xl bg-ink px-4 py-7 text-white sm:px-7 sm:py-9 lg:px-10 lg:py-11">
          <div className="max-w-3xl">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/10 px-3 py-1 font-label-caps text-[10px] text-white/80">
                PR Pulse Early Access
              </span>
              <span className="rounded-full bg-[#0B5FFF] px-3 py-1 font-label-caps text-[10px] text-white">
                Repute Labs
              </span>
            </div>
            <h2 className="font-headline-lg text-[30px] leading-tight text-white sm:text-[38px]">
              Help & Support
            </h2>
            <p className="mt-3 max-w-2xl font-body-sm text-body-sm leading-relaxed text-white/65">
              Learn how to connect sources, monitor projects, review signals, develop PR directions, and keep your
              workspace organised.
            </p>

            <label className="relative mt-6 block max-w-2xl">
              <span className="sr-only">Search PR Pulse help</span>
              <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[20px] text-slate">
                search
              </span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full rounded-full bg-white py-3.5 pl-12 pr-4 font-body-sm text-body-sm text-ink outline-none transition-all placeholder:text-slate/60 focus:ring-4 focus:ring-[#0B5FFF]/30"
                placeholder="Search projects, RSS feeds, signals, Creative Lab..."
                type="search"
              />
            </label>
          </div>
        </section>

        <nav
          aria-label="Help categories"
          className="custom-scrollbar mt-5 flex gap-2 overflow-x-auto pb-2 sm:mt-6"
        >
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              className={`shrink-0 rounded-full px-4 py-2 font-body-sm text-body-sm font-semibold transition-colors ${
                activeCategory === category
                  ? 'bg-ink text-white'
                  : 'bg-surface-container-low text-slate hover:text-ink'
              }`}
            >
              {category}
            </button>
          ))}
        </nav>

        <section className="mt-7 sm:mt-9">
          <SectionHeading
            eyebrow="Quick guidance"
            title="Start with the PR Pulse workflow"
            description="Open the relevant product area or review the guidance before continuing your task."
          />

          {filteredArticles.length > 0 ? (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredArticles.map((article) => (
                <HelpCard key={article.title} article={article} />
              ))}
            </div>
          ) : (
            <EmptySearch query={query} />
          )}
        </section>

        <section className="mt-10 sm:mt-12">
          <SectionHeading
            eyebrow="How it works"
            title="From signal to PR direction"
            description="PR Pulse keeps the workflow structured while leaving final judgement and approval with the user."
          />

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['1', 'Sources', 'Connect trusted RSS or Atom feeds.'],
              ['2', 'Projects', 'Define clients, competitors, sectors, and keywords.'],
              ['3', 'Signals', 'Review matching coverage and relevance.'],
              ['4', 'Creative Lab', 'Develop strategic directions using context and proof points.'],
              ['5', 'Saved Assets', 'Store useful stories, opportunities, and directions.'],
            ].map(([number, title, description]) => (
              <div key={number} className="rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0B5FFF]/10 font-body-sm text-body-sm font-bold text-[#0B5FFF]">
                  {number}
                </span>
                <h3 className="mt-4 font-body-md font-semibold text-ink">{title}</h3>
                <p className="mt-1 font-metadata text-metadata leading-relaxed text-slate">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10 sm:mt-12">
          <SectionHeading
            eyebrow="Troubleshooting"
            title="Resolve common issues"
            description="Check these items before changing your project or source configuration."
          />

          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {troubleshooting.map((item) => (
              <article key={item.title} className="rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-low text-[#0B5FFF]">
                    <span className="material-symbols-outlined text-[19px]">{item.icon}</span>
                  </span>
                  <h3 className="font-section-header text-section-header text-ink">{item.title}</h3>
                </div>
                <ol className="mt-5 space-y-3">
                  {item.steps.map((step, index) => (
                    <li key={step} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-container-low text-[10px] font-bold text-slate">
                        {index + 1}
                      </span>
                      <span className="font-body-sm text-body-sm leading-relaxed text-slate">{step}</span>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10 sm:mt-12">
          <SectionHeading
            eyebrow="Frequently asked"
            title="PR Pulse questions"
            description="Clear answers about monitoring, AI-assisted directions, saved assets, and workspace access."
          />

          <div className="mt-5 overflow-hidden rounded-2xl bg-canvas ring-1 ring-border">
            {filteredFaqs.length > 0 ? (
              filteredFaqs.map((faq, index) => {
                const isOpen = openFaq === index

                return (
                  <div key={faq.question} className="border-b border-border last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : index)}
                      aria-expanded={isOpen}
                      className="flex w-full items-start justify-between gap-4 px-4 py-4 text-left sm:px-6 sm:py-5"
                    >
                      <span className="font-body-md font-semibold leading-snug text-ink">{faq.question}</span>
                      <span
                        className={`material-symbols-outlined shrink-0 text-[20px] text-slate transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      >
                        expand_more
                      </span>
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-5 sm:px-6 sm:pb-6">
                        <p className="max-w-3xl font-body-sm text-body-sm leading-relaxed text-slate">{faq.answer}</p>
                      </div>
                    )}
                  </div>
                )
              })
            ) : (
              <EmptySearch query={query} compact />
            )}
          </div>
        </section>

        <section className="mt-10 rounded-2xl bg-surface-container-low p-5 sm:mt-12 sm:p-7">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 max-w-2xl">
              <p className="font-label-caps text-label-caps text-[#0B5FFF]">Still need help?</p>
              <h2 className="mt-2 font-section-header text-[21px] leading-tight text-ink sm:text-[24px]">
                Contact your Repute Labs Early Access representative
              </h2>
              <p className="mt-2 font-body-sm text-body-sm leading-relaxed text-slate">
                Share the affected project, feed URL, what you expected to happen, and any visible error message.
                Do not include passwords, API keys, or private credentials.
              </p>
            </div>
            <Link
              to="/settings"
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 font-body-sm text-body-sm font-semibold text-white transition-colors hover:bg-[#0B5FFF] md:w-auto"
            >
              Open support settings
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}

function HelpCard({ article }: { article: HelpArticle }) {
  const content = (
    <>
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B5FFF]/10 text-[#0B5FFF]">
        <span className="material-symbols-outlined text-[19px]">{article.icon}</span>
      </span>
      <h3 className="mt-4 font-section-header text-section-header text-ink">{article.title}</h3>
      <p className="mt-2 flex-1 font-body-sm text-body-sm leading-relaxed text-slate">{article.description}</p>
      <span className="mt-5 inline-flex items-center gap-2 font-body-sm text-body-sm font-semibold text-[#0B5FFF]">
        Open section
        <span className="material-symbols-outlined text-[17px] transition-transform group-hover:translate-x-0.5">arrow_forward</span>
      </span>
    </>
  )

  if (!article.to) {
    return <article className="flex min-w-0 flex-col rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6">{content}</article>
  }

  return (
    <Link
      to={article.to}
      className="group flex min-w-0 flex-col rounded-2xl bg-canvas p-5 ring-1 ring-border transition-all duration-200 ease-out hover:-translate-y-[3px] hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.16)] hover:ring-[#0B5FFF]/40 motion-reduce:transform-none sm:p-6"
    >
      {content}
    </Link>
  )
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string
  title: string
  description: string
}) {
  return (
    <div>
      <p className="font-label-caps text-label-caps text-[#0B5FFF]">{eyebrow}</p>
      <h2 className="mt-2 break-words font-headline-lg text-[25px] leading-tight text-ink sm:text-[30px]">
        {title}
      </h2>
      <p className="mt-2 max-w-2xl font-body-sm text-body-sm leading-relaxed text-slate">{description}</p>
    </div>
  )
}

function EmptySearch({ query, compact = false }: { query: string; compact?: boolean }) {
  return (
    <div className={`rounded-2xl bg-surface-container-low px-4 text-center ${compact ? 'py-8' : 'mt-5 py-12'}`}>
      <span className="material-symbols-outlined text-[32px] text-slate">search_off</span>
      <p className="mt-2 font-body-md font-semibold text-ink">No help content found</p>
      <p className="mt-1 font-body-sm text-body-sm text-slate">
        Try a different keyword{query ? ` instead of “${query}”` : ''}.
      </p>
    </div>
  )
}