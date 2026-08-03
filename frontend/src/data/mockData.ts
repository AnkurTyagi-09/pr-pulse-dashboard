export type Signal = {
  id: string
  source: string
  timeAgo: string
  headline: string
  excerpt: string
  tags: { label: string; highlight?: boolean }[]
  highRelevance?: boolean
  opportunity: {
    eyebrow: string
    whatHappened: string
    whyItMatters: string
    aiRecommendation: string
  }
}

export type Project = {
  id: string
  name: string
  icon: string
  status: 'Active' | 'Archived' | 'Draft'
  description: string
  keywords: number
  feeds: number
  newMatchesToday: number
  savedOps: number
}

export const projects: Project[] = [
  {
    id: 'proj-1',
    name: 'Enterprise AI India',
    icon: 'hub',
    status: 'Active',
    description:
      "Monitoring institutional adoption of LLMs across Indian tech hubs and regulatory shifts in the MEITY framework.",
    keywords: 12,
    feeds: 8,
    newMatchesToday: 24,
    savedOps: 156,
  },
  {
    id: 'proj-2',
    name: 'Global Semi Crisis',
    icon: 'memory',
    status: 'Active',
    description: 'Supply chain intelligence for TSMC, Intel, and Samsung. Focused on fab delays and geopolitical trade sanctions.',
    keywords: 45,
    feeds: 32,
    newMatchesToday: 82,
    savedOps: 412,
  },
  {
    id: 'proj-3',
    name: 'ESG Regulation 2024',
    icon: 'eco',
    status: 'Active',
    description: 'Tracking European Commission directives on sustainability reporting and corporate greenwashing investigations.',
    keywords: 18,
    feeds: 12,
    newMatchesToday: 5,
    savedOps: 89,
  },
  {
    id: 'proj-4',
    name: 'Fintech Disruptors UK',
    icon: 'payments',
    status: 'Active',
    description: "Monitoring London's challenger bank ecosystem, FCA regulatory sandbox participants, and Series B+ funding rounds.",
    keywords: 27,
    feeds: 14,
    newMatchesToday: 12,
    savedOps: 203,
  },
]

export const healthOverview = {
  activeProjects: { value: 14, max: 20 },
  signalVelocity: '+12%',
  storage: '4.2 TB',
}

export const crossProjectInsight = {
  title: 'Regulatory Convergence Detected',
  body: "AI models suggest a high (84%) probability that India's LLM framework will mirror the ESG 2024 reporting requirements for environmental compute footprints. Consider cross-referencing your 'Enterprise AI India' corridor with 'ESG Regulation 2024'.",
  tags: ['Geopolitics', 'High Confidence'],
}

export type Direction = {
  id: string
  angle: string
  accent: 'blue' | 'violet'
  title: string
  relevance: string
  audience: string
  proofPoints: string[]
}

export const storyContext = {
  eyebrow: 'Current Narrative Context',
  headline: 'Indian enterprises move AI programmes from experiments to full operating models',
  badge: 'Trending News',
  summary:
    "Recent industry reports indicate a significant shift in the Indian tech ecosystem. Enterprises are no longer just 'playing' with generative AI in silos; they are now restructuring core operations to integrate AI at scale, focusing on measurable ROI and long-term customer value.",
}

export const directions: Direction[] = [
  {
    id: 'dir-1',
    angle: 'Angle: The Structural Pivot',
    accent: 'violet',
    title: 'From AI experiments to operating models',
    relevance: 'Direct alignment with the reported shift from pilots to production-ready AI frameworks.',
    audience: 'CTOs, COOs, and Enterprise Strategy Leaders across India Inc.',
    proofPoints: [
      "Case study: How Enterprise X reduced operational friction by 40% using 'AI-first' workflows.",
      'Internal data showing a 3x increase in enterprise-wide LLM deployments since Q3.',
    ],
  },
  {
    id: 'dir-2',
    angle: 'Angle: The Customer Experience Frontier',
    accent: 'blue',
    title: 'Why customer experience will determine enterprise AI value',
    relevance: 'Leverages the operational model shift to highlight the end-user benefit as the true North Star.',
    audience: 'CMOs, Chief Product Officers, and B2B SaaS Founders.',
    proofPoints: [
      'Survey results indicating 80% of CXOs view AI as a primary tool for churn reduction.',
      "Upcoming whitepaper preview on 'Hyper-personalized' support models.",
    ],
  },
]

export const realtimeSignals = [
  {
    id: 'rt-1',
    color: 'bg-semantic-rss',
    text: "Competitor A just released a statement on 'Responsible AI' in India.",
    timeAgo: '2 mins ago',
  },
  {
    id: 'rt-2',
    color: 'bg-semantic-keyword',
    text: 'Keyword alert: "AI ROI" trending in Tier-1 Business media.',
    timeAgo: '15 mins ago',
  },
]

export type SavedItemType = 'Stories' | 'Opportunities' | 'PR Directions'
export type SavedStatus = 'IN PROGRESS' | 'SAVED' | 'USED'

export type SavedItem = {
  id: string
  type: SavedItemType
  icon: string
  title: string
  description: string
  project: string
  dateSaved: string
  status: SavedStatus
}

const typeAccent: Record<SavedItemType, string> = {
  Stories: '#0B5FFF',
  Opportunities: '#10B981',
  'PR Directions': '#7C3AED',
}
export const savedItemTypeAccent = typeAccent

const statusAccent: Record<SavedStatus, string> = {
  'IN PROGRESS': '#0B5FFF',
  SAVED: '#10B981',
  USED: '#5B667A',
}
export const savedStatusAccent = statusAccent

export const savedItems: SavedItem[] = [
  {
    id: 'saved-1',
    type: 'Stories',
    icon: 'auto_awesome',
    title: 'Q3 Fintech Sustainability Narrative: The Shift to Circular Banking',
    description:
      'An investigative angle focusing on how major European banks are transitioning their portfolio to circular economy models, perfect for Tier 1 business placements.',
    project: 'Global Expansion 2024',
    dateSaved: 'Oct 24, 2023',
    status: 'IN PROGRESS',
  },
  {
    id: 'saved-2',
    type: 'Opportunities',
    icon: 'campaign',
    title: 'Panel: The Future of Responsible AI at CES 2025',
    description:
      'Speaking opportunity for the CTO on the ethics panel. Submission deadline is approaching in 2 weeks. High impact visibility.',
    project: 'Thought Leadership',
    dateSaved: 'Nov 1, 2023',
    status: 'SAVED',
  },
  {
    id: 'saved-3',
    type: 'PR Directions',
    icon: 'explore',
    title: 'Crisis Protocol: Data Privacy Vulnerability Response',
    description:
      'Pre-emptive directional strategy for internal stakeholder management in case of localized data breaches. Highly sensitive.',
    project: 'Risk Mitigation',
    dateSaved: 'Oct 15, 2023',
    status: 'USED',
  },
]

export const curationInsight = {
  headline: 'Sustainability Narratives',
  body: "Your saved items show a high correlation with Sustainability Narratives. We've detected 3 new related signals in your morning feed.",
  relatedSignals: ['Carbon-neutral manufacturing in SEA', 'Impact of Green Bonds on ROI'],
}

export type FeedSource = {
  id: string
  name: string
  url: string
  category: string
  projectsActive: number
  syncStatus: 'Optimal' | 'Latency'
  active: boolean
}

export const feedsSummary = {
  activeFeeds: { value: 124, delta: '+8 this week' },
  categories: { value: 12, tags: ['Tech', 'Policy', 'Auto'] },
  syncHealth: { value: '98.2%', note: '2 feeds reporting latency' },
}

export const feedSources: FeedSource[] = [
  {
    id: 'feed-1',
    name: 'TechWire India',
    url: 'techwire.in/feed/rss',
    category: 'Technology',
    projectsActive: 4,
    syncStatus: 'Optimal',
    active: true,
  },
  {
    id: 'feed-2',
    name: 'Financial Express News',
    url: 'financialexpress.com/india/feed',
    category: 'Economy',
    projectsActive: 2,
    syncStatus: 'Optimal',
    active: true,
  },
  {
    id: 'feed-3',
    name: 'Mint Live RSS',
    url: 'livemint.com/rss/companies',
    category: 'Corporate',
    projectsActive: 7,
    syncStatus: 'Latency',
    active: true,
  },
]

export const summaryStats = [
  { label: 'New Stories', value: '124', trend: '12%', trendDirection: 'up' as const },
  { label: 'Keyword Matches', value: '42', note: 'Active Monitoring', noteColor: 'text-semantic-keyword' },
  { label: 'Potential Opportunities', value: '8', badge: 'URGENT', accent: true },
  { label: 'Saved this week', value: '15', note: 'Archived in Labs', noteColor: 'text-slate' },
]

export const signals: Signal[] = [
  {
    id: 'sig-1',
    source: 'TechWire',
    timeAgo: '14m ago',
    headline: 'Indian enterprises move AI programmes from pilot projects to operating workflows',
    excerpt:
      'A significant shift is occurring in the Indian IT sector as major enterprises transition from experimental generative AI pilots to full-scale production-grade workflows...',
    tags: [{ label: 'enterprise AI' }, { label: 'AI agents' }, { label: 'Technology', highlight: true }],
    highRelevance: true,
    opportunity: {
      eyebrow: 'Reactive Commentary',
      whatHappened:
        "TechWire reports that the 'pilot purgatory' era of generative AI in India is ending. Fortune 500 equivalent companies in the region are integrating AI directly into core business processes like supply chain and customer lifecycle management.",
      whyItMatters:
        "This shift represents a maturation of the market. For our clients, this is a prime window to position as 'Implementation Partners' rather than just 'Visionaries'. There is a growing appetite for case studies on ROI and governance.",
      aiRecommendation:
        'Your client, CloudCore Systems, has three proprietary case studies in this exact domain. This story provides a high-authority backdrop to release your "AI Implementation Roadmap" whitepaper.',
    },
  },
  {
    id: 'sig-2',
    source: 'Economic Daily',
    timeAgo: '42m ago',
    headline: 'Quarterly Policy Review: New Data Privacy frameworks expected next month',
    excerpt:
      'Ministry officials have signaled a tightening of cross-border data transfer protocols, which could impact global SaaS providers operating in the region...',
    tags: [{ label: 'Data Privacy' }, { label: 'Policy' }],
    opportunity: {
      eyebrow: 'Policy Watch',
      whatHappened:
        'Ministry officials signaled tighter cross-border data transfer protocols, expected to be formalized next month, affecting SaaS providers operating in the region.',
      whyItMatters:
        'Clients with data-handling exposure should get ahead of this with a public compliance stance before the frameworks land, rather than reacting after the fact.',
      aiRecommendation:
        'Draft a short "what this means for you" explainer with your compliance-focused clients now, so it is ready to publish the day the frameworks are announced.',
    },
  },
  {
    id: 'sig-3',
    source: 'Green Business',
    timeAgo: '2h ago',
    headline: 'Sustainability reporting now mandatory for mid-cap firms starting FY25',
    excerpt:
      'The new mandate requires ESG disclosures to be audited by third-party agencies, creating a new challenge for corporate communication teams...',
    tags: [{ label: 'ESG' }, { label: 'Compliance' }],
    opportunity: {
      eyebrow: 'Regulatory Shift',
      whatHappened:
        'Mid-cap firms must now produce third-party-audited ESG disclosures starting FY25, raising the bar for corporate communications teams.',
      whyItMatters:
        'This creates demand for communications support around first-time ESG audits — an opening for clients who already have sustainability data but no narrative around it.',
      aiRecommendation:
        'Flag this to any mid-cap client without a published ESG report yet; a "getting audit-ready" briefing could be a timely, low-lift piece of thought leadership.',
    },
  },
]