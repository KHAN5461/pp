/**
 * Local zero-dependency Design Knowledge Engine (Mini-RAG).
 * Provides deterministic, < 2ms retrieval of UX laws, visual craft rules,
 * website archetype playbooks, and structural section blueprints.
 */

export type WebsiteArchetype =
  | 'portfolio'
  | 'saas'
  | 'ecommerce'
  | 'dashboard'
  | 'docs'
  | 'agency';

export type DesignRuleCategory =
  | 'ux_law'
  | 'design_system'
  | 'archetype'
  | 'polish'
  | 'saas_pattern'
  | 'motion';

export interface DesignRule {
  id: string;
  law: string;
  category: DesignRuleCategory;
  archetypes?: WebsiteArchetype[];
  elementKinds?: string[];
  auditTags?: string[];
  principle: string;
  actionableFix: string;
}

export interface SectionBlueprint {
  id: string;
  name: string;
  archetypes: WebsiteArchetype[];
  targetSection: string;
  beforePattern: string;
  afterStructure: string;
  layoutSpec: string;
  tailwindHints: string[];
  citedLaws: string[];
}

export interface DesignRuleQuery {
  archetype: WebsiteArchetype;
  auditTags?: string[];
  elementKind?: string;
  userPrompt?: string;
  maxRules?: number;
  maxBlueprints?: number;
  auditScore?: number | null;
  mode?: 'default' | 'polish';
}

export interface DesignKnowledgeSelection {
  rules: DesignRule[];
  blueprints: SectionBlueprint[];
}

// ---------------------------------------------------------------------------
// 1. 20 Core UX Laws
// ---------------------------------------------------------------------------

export const UX_LAW_RULES: readonly DesignRule[] = [
  {
    id: 'ux-fitts-law',
    law: "Fitts's Law",
    category: 'ux_law',
    elementKinds: ['button', 'link', 'input', 'nav'],
    auditTags: ['tap-target'],
    principle:
      'Time to acquire a target shrinks with larger hit area and shorter travel distance. Interactive controls need at least 44x44px comfortable hit targets on touch viewports.',
    actionableFix:
      'Set min-height: 44px and generous horizontal padding (at least 16px) on primary buttons, links, and icon buttons; place key CTAs near the user focal path.',
  },
  {
    id: 'ux-hicks-law',
    law: "Hick's Law",
    category: 'ux_law',
    elementKinds: ['nav', 'container', 'button', 'form'],
    auditTags: ['spacing'],
    principle:
      'Decision time increases logarithmically with the number and complexity of choices presented simultaneously.',
    actionableFix:
      'Cap top-level nav links at 5-6 items, remove competing hero actions, and group secondary links under a clean overflow menu or footer.',
  },
  {
    id: 'ux-von-restorff',
    law: 'Von Restorff Effect',
    category: 'ux_law',
    elementKinds: ['button', 'card', 'pricing'],
    auditTags: ['contrast', 'typography'],
    principle:
      'A single visually distinct element among uniform peers captures attention and recall fastest.',
    actionableFix:
      'Reserve high-contrast solid accent fill for one primary CTA per viewport fold; render secondary actions as quiet outline or ghost buttons.',
  },
  {
    id: 'ux-proximity',
    law: 'Law of Proximity',
    category: 'ux_law',
    elementKinds: ['container', 'form', 'text', 'card'],
    auditTags: ['spacing', 'typography'],
    principle:
      'Objects positioned close together are perceived as a unified group without needing extra divider lines.',
    actionableFix:
      'Keep label-to-input and heading-to-body gaps tight (4-8px) while separating distinct groups or sections with at least 2x-3x larger spacing (24-64px).',
  },
  {
    id: 'ux-common-region',
    law: 'Law of Common Region',
    category: 'ux_law',
    elementKinds: ['card', 'container', 'pricing'],
    auditTags: ['spacing', 'contrast'],
    principle:
      'Elements sharing a clearly bounded tonal surface or subtle outline are immediately parsed as related.',
    actionableFix:
      'Use subtle tonal background shifts (1-2 elevation steps) or hairline borders to group card contents instead of stacking heavy drop shadows.',
  },
  {
    id: 'ux-millers-law',
    law: "Miller's Law",
    category: 'ux_law',
    elementKinds: ['container', 'card', 'nav', 'text'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Working memory comfortably holds 3-5 scannable chunks at a time; dense walls of items cause skim fatigue.',
    actionableFix:
      'Chunk features, KPIs, and checklist bullets into concise groups of 3-5 items with short 2-4 word headings and scannable whitespace.',
  },
  {
    id: 'ux-jakobs-law',
    law: "Jakob's Law",
    category: 'ux_law',
    elementKinds: ['nav', 'form', 'button', 'footer'],
    auditTags: ['spacing'],
    principle:
      'Users spend most of their time on other sites and expect familiar navigation, search, cart, and form placement.',
    actionableFix:
      'Place brand mark top-left, primary utility/CTA top-right, search above content feeds, and keep footer link columns in expected order.',
  },
  {
    id: 'ux-visual-hierarchy',
    law: 'Visual Hierarchy (F/Z-Pattern)',
    category: 'ux_law',
    elementKinds: ['hero', 'text', 'container', 'section'],
    auditTags: ['typography', 'spacing', 'contrast'],
    principle:
      'Readers scan headlines, anchors, and left edges along an F-pattern (text-heavy) or Z-pattern (landing pages) before reading body copy.',
    actionableFix:
      'Establish clear 3-tier emphasis (headline -> subhead/proof -> primary CTA) using size, weight, and luminance rather than all-caps or extra colors.',
  },
  {
    id: 'ux-aesthetic-usability',
    law: 'Aesthetic-Usability Effect',
    category: 'ux_law',
    elementKinds: ['container', 'card', 'image', 'hero'],
    auditTags: ['spacing', 'typography', 'contrast'],
    principle:
      'Polished, harmonious interfaces are perceived as more trustworthy and easier to use even before a single interaction.',
    actionableFix:
      'Align sibling card baselines, balance padding symmetrically, use crisp high-resolution imagery with consistent aspect ratios, and eliminate stray 1px misalignments.',
  },
  {
    id: 'ux-doherty-threshold',
    law: 'Doherty Threshold',
    category: 'ux_law',
    elementKinds: ['button', 'form', 'container'],
    auditTags: [],
    principle:
      'Productivity and perceived quality stay highest when interactions provide visual feedback within 400ms.',
    actionableFix:
      'Ensure immediate hover, active, and pressed state transitions (120-180ms), optimistic button feedback, and lightweight skeleton states for async regions.',
  },
  {
    id: 'ux-progressive-disclosure',
    law: 'Zeigarnik / Progressive Disclosure',
    category: 'ux_law',
    elementKinds: ['container', 'form', 'nav', 'section'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Showing only the core action upfront and revealing advanced controls on demand lowers cognitive load while motivating completion.',
    actionableFix:
      'Surface the primary 20% workflow immediately, move optional filters or technical specs behind expandable accordions or drawers, and show concise step progress.',
  },
  {
    id: 'ux-serial-position',
    law: 'Serial Position Effect',
    category: 'ux_law',
    elementKinds: ['nav', 'footer', 'section', 'button'],
    auditTags: ['spacing'],
    principle:
      'People remember the first and last items in a sequence best, while middle items receive less attention.',
    actionableFix:
      'Anchor your strongest value proposition at the hero top, place the primary conversion action at the start/end of nav and page flow, and finish with a focused CTA band.',
  },
  {
    id: 'ux-law-of-similarity',
    law: 'Law of Similarity',
    category: 'ux_law',
    elementKinds: ['button', 'card', 'link', 'badge', 'nav'],
    auditTags: ['spacing', 'contrast'],
    principle:
      'Elements that share the same job should share the same visual style—shape, color, weight, and spacing—so users instantly predict behavior.',
    actionableFix:
      'Standardize radius, padding, and color tokens across sibling cards, links, and buttons; never style static labels identically to interactive controls.',
  },
  {
    id: 'ux-recognition-over-recall',
    law: 'Recognition over Recall',
    category: 'ux_law',
    elementKinds: ['nav', 'button', 'input', 'form', 'toolbar'],
    auditTags: ['typography', 'tap-target'],
    principle:
      'Users scan and recognize visible labels and cues faster than they remember hidden icons, shortcuts, or prior screen state.',
    actionableFix:
      'Pair ambiguous icons with concise labels or tooltips, show active filter values visibly, and display current format hints directly beside inputs.',
  },
  {
    id: 'ux-peak-end-rule',
    law: 'Peak-End Rule',
    category: 'ux_law',
    elementKinds: ['button', 'modal', 'footer', 'card'],
    auditTags: ['contrast', 'spacing'],
    principle:
      'People judge an experience primarily by its most intense moment and how it finishes rather than the average of every step.',
    actionableFix:
      'Polish the key action moment and completion or export state with clear confirmation copy, crisp visual hierarchy, and one logical next action.',
  },
  {
    id: 'ux-goal-gradient',
    law: 'Goal-Gradient Effect',
    category: 'ux_law',
    elementKinds: ['form', 'modal', 'section', 'card'],
    auditTags: ['spacing', 'typography'],
    principle:
      'Motivation accelerates as users perceive measurable progress getting closer to finishing a multi-step flow.',
    actionableFix:
      'Add a clear step counter or progress bar to onboarding, checkout, and multi-step forms; show how few steps remain.',
  },
  {
    id: 'ux-teslers-law',
    law: "Tesler's Law",
    category: 'ux_law',
    elementKinds: ['form', 'input', 'toolbar', 'container'],
    auditTags: ['spacing'],
    principle:
      'Every system has irreducible complexity; good interfaces absorb that complexity instead of pushing it onto the user.',
    actionableFix:
      'Pre-fill smart defaults, auto-format dates and currencies, infer obvious settings automatically, and hide rare overrides behind secondary controls.',
  },
  {
    id: 'ux-postels-law',
    law: "Postel's Law",
    category: 'ux_law',
    elementKinds: ['input', 'form', 'button'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Be liberal in what input you accept from humans and strict in the canonical, predictable output you produce.',
    actionableFix:
      'Trim extra whitespace, accept common phone/date/URL formats without rejecting valid entries, and normalize saved output consistently.',
  },
  {
    id: 'ux-occams-razor',
    law: "Occam's Razor",
    category: 'ux_law',
    elementKinds: ['card', 'container', 'nav', 'toolbar'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Among competing layouts that convey the same meaning, the one with fewer visual elements and less chrome wins.',
    actionableFix:
      'Cut redundant nested borders, duplicate action labels, and decorative dividers; let alignment and spacing carry structure.',
  },
  {
    id: 'ux-feedback-loops',
    law: 'Feedback Loops',
    category: 'ux_law',
    elementKinds: ['button', 'input', 'form', 'link'],
    auditTags: ['contrast', 'tap-target'],
    principle:
      'Every tap, hover, toggle, or submission should return immediate, unambiguous visual confirmation within 100ms.',
    actionableFix:
      'Provide distinct hover, active press, focus ring, pending spinner, and crisp saved/copied confirmation states on every interactive control.',
  },
];

// ---------------------------------------------------------------------------
// 2. 15 Design System & Visual Craft Rules
// ---------------------------------------------------------------------------

export const DESIGN_SYSTEM_RULES: readonly DesignRule[] = [
  {
    id: 'ds-spacing-rhythm',
    law: '4px/8px Spacing Rhythm',
    category: 'design_system',
    elementKinds: ['container', 'card', 'section', 'button'],
    auditTags: ['spacing'],
    principle:
      'Consistent 4px micro / 8px macro increments create visual cadence across margins, padding, and gaps.',
    actionableFix:
      'Snap padding, margin, and gap values to the 4/8px ladder (4, 8, 12, 16, 24, 32, 48, 64, 96px) and remove arbitrary odd-pixel offsets.',
  },
  {
    id: 'ds-wcag-aa-contrast',
    law: 'WCAG AA Contrast',
    category: 'design_system',
    elementKinds: ['text', 'button', 'link', 'input'],
    auditTags: ['contrast'],
    principle:
      'Body text requires at least 4.5:1 luminance contrast; large text (≥24px or ≥18px bold) and interactive UI boundaries require at least 3:1.',
    actionableFix:
      'Darken muted body copy on light backgrounds (e.g., #475569 or darker on white) and brighten low-contrast labels on dark surfaces (#CBD5E1+ on #0F172A).',
  },
  {
    id: 'ds-modular-type-scale',
    law: 'Modular Type Scale',
    category: 'design_system',
    elementKinds: ['hero', 'text', 'section'],
    auditTags: ['typography'],
    principle:
      'A clear modular ratio makes hierarchy effortless; primary H1 headlines should be at least 2x the body font size (typically 2.25x-3.5x on landing heroes).',
    actionableFix:
      'Set body copy at 15-16px (line-height 1.5-1.6), H2 at 1.5x-2x body, and H1 at 2.25x-3.5x body with tight tracking (-0.02em to -0.03em) and line-height 1.05-1.15.',
  },
  {
    id: 'ds-reading-measure',
    law: '45-75ch Reading Measure',
    category: 'design_system',
    elementKinds: ['text', 'section', 'container'],
    auditTags: ['typography', 'overflow'],
    principle:
      'Lines longer than 75 characters exhaust eye tracking; lines shorter than 45 characters break reading rhythm.',
    actionableFix:
      'Constrain prose paragraphs and hero subtitles to max-w-prose or max-w-[60ch]–[65ch] even inside wide full-bleed containers.',
  },
  {
    id: 'ds-font-family-cap',
    law: 'Max 2 Font Families',
    category: 'design_system',
    elementKinds: ['text', 'hero'],
    auditTags: ['typography'],
    principle:
      'Using more than two font families fragments brand cohesion and increases font-loading latency.',
    actionableFix:
      'Consolidate to one primary sans/display family (plus an optional monospace accent for code/metrics) and vary weight and size instead of mixing extra typefaces.',
  },
  {
    id: 'ds-color-balance',
    law: '60-30-10 Color Balance',
    category: 'design_system',
    elementKinds: ['container', 'hero', 'button', 'section'],
    auditTags: ['contrast'],
    principle:
      'Calm visual weight uses ~60% neutral canvas, ~30% secondary tonal surfaces/text, and ~10% high-intent accent.',
    actionableFix:
      'Strip redundant bright fills from passive badges and decorative backgrounds so brand accent color signals only active states and primary CTAs.',
  },
  {
    id: 'ds-tonal-elevation',
    law: 'Tonal Surface Elevation',
    category: 'design_system',
    elementKinds: ['card', 'container', 'modal'],
    auditTags: ['contrast', 'spacing'],
    principle:
      'Material 3 tonal surface steps communicate depth cleaner than thick opaque borders or muddy nested drop shadows.',
    actionableFix:
      'Replace heavy 2px borders and dark shadows with subtle luminance steps between canvas and card surface plus a soft 1px low-alpha hairline.',
  },
  {
    id: 'ds-verb-first-cta',
    law: 'Verb-First CTA Microcopy',
    category: 'design_system',
    elementKinds: ['button', 'link'],
    auditTags: ['typography'],
    principle:
      'Action-oriented verbs tell users exactly what happens next, beating generic labels like "Submit" or "Click here".',
    actionableFix:
      'Rewrite vague CTAs into 2-4 word verb-object phrases ("Start free trial", "View case study", "Add to bag", "Book a call").',
  },
  {
    id: 'ds-zero-mobile-overflow',
    law: 'Zero Mobile Overflow',
    category: 'design_system',
    elementKinds: ['container', 'section', 'image', 'nav'],
    auditTags: ['overflow'],
    principle:
      'Any horizontal scroll at 375px-390px viewport breaks layout trust and clips essential navigation or CTAs.',
    actionableFix:
      'Replace fixed pixel widths with max-w-full / w-full, add min-w-0 to flex/grid children, wrap wide tables in overflow-x-auto, and stack multi-column grids to 1 column on small screens.',
  },
  {
    id: 'ds-radius-ladder',
    law: 'Consistent Corner-Radius Ladder',
    category: 'design_system',
    elementKinds: ['card', 'button', 'input', 'container'],
    auditTags: ['spacing'],
    principle:
      'Nested corners feel harmonious when inner radius equals outer radius minus padding (or follows one disciplined scale).',
    actionableFix:
      'Standardize on 3 radius tokens (e.g., 8px inputs/chips, 12-16px cards, 20-24px panels/modals or full pill for tags) and avoid mixing sharp 0px and pill buttons randomly.',
  },
  {
    id: 'ds-optical-button-padding',
    law: 'Optical Button Padding (2:1)',
    category: 'design_system',
    elementKinds: ['button', 'link'],
    auditTags: ['spacing', 'tap-target'],
    principle:
      'Because text has more vertical breathing room than horizontal edge clearance, buttons look balanced at roughly 2:1 horizontal-to-vertical padding.',
    actionableFix:
      'Use paired ratios such as py-2.5 px-5 (10/20px) or py-3 px-6 (12/24px), keep labels on one line (whitespace-nowrap), and align leading/trailing icons with gap-2.',
  },
  {
    id: 'ds-card-density-limit',
    law: 'Card Density Limits',
    category: 'design_system',
    elementKinds: ['card', 'container'],
    auditTags: ['spacing', 'typography'],
    principle:
      'Overloaded cards turn scan grids into miniature spreadsheets; each card should answer one clear question.',
    actionableFix:
      'Keep cards to 3-4 information units max (media/icon, title, 1-2 line summary, single action or key metric) and trim redundant tags or timestamps.',
  },
  {
    id: 'ds-focus-visible-rings',
    law: 'Focus-Visible Rings',
    category: 'design_system',
    elementKinds: ['button', 'link', 'input'],
    auditTags: ['contrast', 'tap-target'],
    principle:
      'Keyboard and assistive-tech users rely on unmistakable focus indicators on every interactive element.',
    actionableFix:
      'Add focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 with a high-contrast accent ring instead of stripping focus outlines.',
  },
  {
    id: 'ds-alignment-grid',
    law: 'Alignment Grid Discipline',
    category: 'design_system',
    elementKinds: ['container', 'section', 'card', 'hero'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Shared vertical and horizontal edges visually anchor unrelated content and eliminate amateur drift.',
    actionableFix:
      'Use a consistent centered container (max-w-6xl or max-w-7xl mx-auto px-6) across header, main sections, and footer, and lock sibling cards to equal height.',
  },
  {
    id: 'ds-reduced-motion',
    law: 'Reduced-Motion Respect',
    category: 'design_system',
    elementKinds: ['container', 'section', 'hero'],
    auditTags: ['spacing'],
    principle:
      'Subtle motion reinforces spatial continuity, but aggressive parallax or infinite loops trigger discomfort and hurt focus.',
    actionableFix:
      'Keep UI transitions crisp (150-300ms ease-out), animate only transform/opacity, and wrap decorative animations with motion-reduce:transition-none.',
  },
];

// ---------------------------------------------------------------------------
// 3. 6 Website Archetype Playbooks (6 concise rules each)
// ---------------------------------------------------------------------------

export const ARCHETYPE_RULES: readonly DesignRule[] = [
  // Portfolio (6)
  {
    id: 'arch-portfolio-proof-above-fold',
    law: 'Portfolio: Lead With Proof',
    category: 'archetype',
    archetypes: ['portfolio'],
    elementKinds: ['hero', 'image', 'container'],
    auditTags: ['typography', 'spacing'],
    principle:
      'Recruiters and clients evaluate taste in under 5 seconds; abstract bios bury actual craft.',
    actionableFix:
      'Pair a tight 1-line positioning statement with a crisp flagship project preview or curated visual reel above the fold.',
  },
  {
    id: 'arch-portfolio-case-study-outcome',
    law: 'Portfolio: Outcome-Driven Cards',
    category: 'archetype',
    archetypes: ['portfolio'],
    elementKinds: ['card', 'text'],
    auditTags: ['typography', 'spacing'],
    principle:
      'Project cards that list only a title fail to communicate role, scope, or measurable impact.',
    actionableFix:
      'Format each card with a clean high-res cover, project title, concise role/year tag, and one concrete outcome line.',
  },
  {
    id: 'arch-portfolio-curated-count',
    law: 'Portfolio: Curate 3-6 Flagship Works',
    category: 'archetype',
    archetypes: ['portfolio'],
    elementKinds: ['container', 'card'],
    auditTags: ['spacing'],
    principle:
      'One weak filler project drags down perceived quality across the whole portfolio.',
    actionableFix:
      'Feature 3-6 strongest works in a breathable 2-column grid with consistent aspect ratios (e.g., aspect-[16/10]).',
  },
  {
    id: 'arch-portfolio-quiet-chrome',
    law: 'Portfolio: Quiet Editorial Chrome',
    category: 'archetype',
    archetypes: ['portfolio'],
    elementKinds: ['nav', 'container'],
    auditTags: ['contrast', 'spacing'],
    principle:
      'Busy gradients and heavy UI chrome compete directly with showcased creative work.',
    actionableFix:
      'Keep nav to 3-4 links plus one subtle Contact/Resume CTA and let imagery carry color energy.',
  },
  {
    id: 'arch-portfolio-fast-contact',
    law: 'Portfolio: Frictionless Contact Path',
    category: 'archetype',
    archetypes: ['portfolio'],
    elementKinds: ['button', 'footer', 'form'],
    auditTags: ['tap-target'],
    principle:
      'Hidden email links or 8-field forms cost high-intent freelance and hiring leads.',
    actionableFix:
      'Provide a direct one-click email/calendar CTA and availability status in both the hero or nav and the closing footer band.',
  },
  {
    id: 'arch-portfolio-narrative-rhythm',
    law: 'Portfolio: Editorial Type & Rhythm',
    category: 'archetype',
    archetypes: ['portfolio'],
    elementKinds: ['text', 'section'],
    auditTags: ['typography'],
    principle:
      'Distinct typographic poise and generous whitespace immediately signal senior craft.',
    actionableFix:
      'Keep bio prose under 60ch, give major sections 80-112px vertical breathing room, and pair display headings with calm neutral body text.',
  },

  // SaaS (6)
  {
    id: 'arch-saas-value-clarity',
    law: 'SaaS: 5-Second Value Clarity',
    category: 'archetype',
    archetypes: ['saas'],
    elementKinds: ['hero', 'text', 'button'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Visitors bounce if the hero uses clever slogans instead of stating who the product helps and what outcome it delivers.',
    actionableFix:
      'Lead with an outcome-first H1, a 1-2 line explanatory subhead, one dominant primary CTA (e.g., "Start free trial"), and a real product UI preview.',
  },
  {
    id: 'arch-saas-product-visual-proof',
    law: 'SaaS: Real Product Proof',
    category: 'archetype',
    archetypes: ['saas'],
    elementKinds: ['hero', 'image', 'container'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Abstract stock illustrations fail to build confidence in how the software actually feels to use.',
    actionableFix:
      'Frame a crisp annotated UI screenshot or live interactive preview inside a subtle tonal bevel right beside or below the hero headline.',
  },
  {
    id: 'arch-saas-social-proof-strip',
    law: 'SaaS: Immediate Trust Anchors',
    category: 'archetype',
    archetypes: ['saas'],
    elementKinds: ['section', 'image'],
    auditTags: ['spacing', 'contrast'],
    principle:
      'Early credibility cues reduce skepticism before visitors invest time scrolling features.',
    actionableFix:
      'Insert a quiet monochrome strip of 4-6 customer logos or one verified quantitative stat directly beneath the hero.',
  },
  {
    id: 'arch-saas-anchored-pricing',
    law: 'SaaS: 3-Tier Anchored Pricing',
    category: 'archetype',
    archetypes: ['saas'],
    elementKinds: ['card', 'button', 'container'],
    auditTags: ['contrast', 'spacing'],
    principle:
      'Too many plans trigger analysis paralysis, while flat equal cards hide the recommended option.',
    actionableFix:
      'Show 3 balanced tiers (Starter / Pro / Enterprise), highlight the middle tier with a subtle accent border + badge, and cap bullet lists at 5-6 differentiators.',
  },
  {
    id: 'arch-saas-bento-benefits',
    law: 'SaaS: Benefit-Led Bento Features',
    category: 'archetype',
    archetypes: ['saas'],
    elementKinds: ['card', 'container', 'section'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Uniform walls of 9 icon boxes blur together and get skipped.',
    actionableFix:
      'Group 4-6 core capabilities into an asymmetric Bento grid pairing headline benefits with focused micro-UI visuals.',
  },
  {
    id: 'arch-saas-objection-faq',
    law: 'SaaS: Focused Closing CTA + FAQ',
    category: 'archetype',
    archetypes: ['saas'],
    elementKinds: ['section', 'footer', 'button'],
    auditTags: ['typography', 'spacing'],
    principle:
      'High-intent evaluators hesitate on security, billing, and setup effort right before signing up.',
    actionableFix:
      'Place a compact 4-6 item accordion FAQ immediately above a single focused conversion band reiterating the primary CTA and risk reducer.',
  },

  // E-commerce (6)
  {
    id: 'arch-ecom-buybox-clarity',
    law: 'E-commerce: Above-Fold Buy Box',
    category: 'archetype',
    archetypes: ['ecommerce'],
    elementKinds: ['button', 'text', 'image', 'container'],
    auditTags: ['tap-target', 'contrast', 'typography'],
    principle:
      'Shoppers need product title, price, variant choice, stock cue, and Add to Cart immediately visible without scrolling.',
    actionableFix:
      'Use a 2-column gallery + sticky buy box pairing crisp price hierarchy, clear swatch pills, and a full-width ≥48px primary Add to Cart button.',
  },
  {
    id: 'arch-ecom-price-confidence',
    law: 'E-commerce: Price & Shipping Transparency',
    category: 'archetype',
    archetypes: ['ecommerce'],
    elementKinds: ['text', 'card'],
    auditTags: ['contrast', 'typography'],
    principle:
      'Hidden shipping fees or unclear discount math cause the majority of cart abandonment.',
    actionableFix:
      'Display total price prominently (tabular numerals), pair compare-at strikethroughs quietly, and list shipping/returns reassurance right below the CTA.',
  },
  {
    id: 'arch-ecom-visual-swatches',
    law: 'E-commerce: Scannable Imagery & Ratios',
    category: 'archetype',
    archetypes: ['ecommerce'],
    elementKinds: ['image', 'card'],
    auditTags: ['overflow', 'spacing'],
    principle:
      'Mismatched product photo crops break grid polish and make items feel less reliable.',
    actionableFix:
      'Enforce uniform aspect ratios (aspect-[4/5] or aspect-square) with object-cover on clean neutral backgrounds and crisp hover state.',
  },
  {
    id: 'arch-ecom-filter-sort',
    law: 'E-commerce: Effortless Filtering',
    category: 'archetype',
    archetypes: ['ecommerce'],
    elementKinds: ['nav', 'container', 'button'],
    auditTags: ['tap-target', 'overflow'],
    principle:
      'Large catalogs overwhelm shoppers unless category, price, and availability filters are one tap away.',
    actionableFix:
      'Provide a clean horizontal chip bar or collapsible filter drawer with active filter chips and an obvious Clear all reset.',
  },
  {
    id: 'arch-ecom-review-proof',
    law: 'E-commerce: Embedded Review Proof',
    category: 'archetype',
    archetypes: ['ecommerce'],
    elementKinds: ['card', 'text'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Star ratings and verified buyer cues next to the title convert better than buried testimonial walls.',
    actionableFix:
      'Surface compact star rating + review count beside the product title and link directly to a scannable review summary with pros/fit tags.',
  },
  {
    id: 'arch-ecom-checkout-friction',
    law: 'E-commerce: Low-Friction Checkout',
    category: 'archetype',
    archetypes: ['ecommerce'],
    elementKinds: ['form', 'button'],
    auditTags: ['tap-target', 'spacing'],
    principle:
      'Unnecessary form fields and distracting promos inside checkout kill conversion.',
    actionableFix:
      'Keep checkout single-column, auto-focus the first field, label clearly above inputs, and remove outbound marketing links.',
  },

  // Dashboard (6)
  {
    id: 'arch-dash-kpi-hierarchy',
    law: 'Dashboard: Inverted Pyramid KPIs',
    category: 'archetype',
    archetypes: ['dashboard'],
    elementKinds: ['card', 'text', 'container'],
    auditTags: ['typography', 'spacing'],
    principle:
      'Operators scan top-level health metrics first, trends second, and granular rows last.',
    actionableFix:
      'Place 3-4 compact KPI cards (tabular-nums value + concise label + delta badge) along the top band before charts and data tables.',
  },
  {
    id: 'arch-dash-density-breathing',
    law: 'Dashboard: Balanced Data Density',
    category: 'archetype',
    archetypes: ['dashboard'],
    elementKinds: ['container', 'card'],
    auditTags: ['spacing', 'overflow'],
    principle:
      'Cramped tables hide anomalies while oversized marketing padding forces constant scrolling.',
    actionableFix:
      'Use compact 12-16px card padding, 40-44px table row heights, generous horizontal column gaps, and wrap wide tables in overflow-x-auto.',
  },
  {
    id: 'arch-dash-semantic-status',
    law: 'Dashboard: Restraint in Status Color',
    category: 'archetype',
    archetypes: ['dashboard'],
    elementKinds: ['card', 'text', 'button'],
    auditTags: ['contrast'],
    principle:
      'If every metric card is neon green, red, or blue, real alerts vanish into noise.',
    actionableFix:
      'Keep card backgrounds neutral tonal surfaces and apply saturated green/amber/red strictly to deltas, status dots, and critical exceptions.',
  },
  {
    id: 'arch-dash-filter-bar',
    law: 'Dashboard: Unified Filter Header',
    category: 'archetype',
    archetypes: ['dashboard'],
    elementKinds: ['nav', 'container', 'input'],
    auditTags: ['spacing', 'tap-target'],
    principle:
      'Scattering date range, search, and export buttons across separate corners slows daily workflows.',
    actionableFix:
      'Group page title left and date-range picker + search + primary action right in one crisp header toolbar.',
  },
  {
    id: 'arch-dash-tabular-alignment',
    law: 'Dashboard: Tabular Numerals & Alignment',
    category: 'archetype',
    archetypes: ['dashboard'],
    elementKinds: ['text', 'container'],
    auditTags: ['typography'],
    principle:
      'Proportional digits jitter vertically in tables, making column comparisons slow and error-prone.',
    actionableFix:
      'Apply font-variant-numeric: tabular-nums and right-align all numeric, currency, and percentage columns; left-align text labels.',
  },
  {
    id: 'arch-dash-empty-loading-states',
    law: 'Dashboard: Helpful Empty & Filter States',
    category: 'archetype',
    archetypes: ['dashboard'],
    elementKinds: ['container', 'button'],
    auditTags: ['spacing', 'typography'],
    principle:
      'Blank tables after filtering leave users unsure if data failed to load or simply matched zero rows.',
    actionableFix:
      'Render a concise empty message explaining the active filter with a one-click "Reset filters" or primary creation button.',
  },

  // Docs (6)
  {
    id: 'arch-docs-three-column-scan',
    law: 'Docs: Clear Reading Column + Sticky TOC',
    category: 'archetype',
    archetypes: ['docs'],
    elementKinds: ['nav', 'section', 'container'],
    auditTags: ['overflow', 'spacing'],
    principle:
      'Technical readers jump directly to relevant headings rather than reading pages linearly.',
    actionableFix:
      'Pair a collapsible left sidebar tree, a centered 65-72ch prose column, and a slim sticky "On this page" right TOC on desktop.',
  },
  {
    id: 'arch-docs-code-ergonomics',
    law: 'Docs: Scannable Code Blocks',
    category: 'archetype',
    archetypes: ['docs'],
    elementKinds: ['container', 'button'],
    auditTags: ['contrast', 'overflow', 'tap-target'],
    principle:
      'Developers paste code snippets constantly; overflowing or low-contrast code blocks slow integration.',
    actionableFix:
      'Give code blocks horizontal overflow scrolling, clear language label, ≥4.5:1 syntax contrast, and a top-right one-click Copy button.',
  },
  {
    id: 'arch-docs-heading-anchors',
    law: 'Docs: Strong Heading Anchors',
    category: 'archetype',
    archetypes: ['docs'],
    elementKinds: ['text', 'section'],
    auditTags: ['typography', 'spacing'],
    principle:
      'Weak spacing between sections makes long reference pages blur into a single wall of text.',
    actionableFix:
      'Separate H2 blocks with mt-12 pt-6 subtle dividers, maintain clear H2 > H3 contrast, and ensure generous line-height (1.65) on body prose.',
  },
  {
    id: 'arch-docs-search-first',
    law: 'Docs: Instant Search Affordance',
    category: 'archetype',
    archetypes: ['docs'],
    elementKinds: ['nav', 'input', 'button'],
    auditTags: ['tap-target'],
    principle:
      'Returning users prefer Cmd+K search over drilling through nested navigation trees.',
    actionableFix:
      'Expose a prominent search trigger pill with keyboard hint (⌘K) in the top bar across every documentation page.',
  },
  {
    id: 'arch-docs-callouts',
    law: 'Docs: Restrained Semantic Callouts',
    category: 'archetype',
    archetypes: ['docs'],
    elementKinds: ['card', 'text'],
    auditTags: ['contrast', 'spacing'],
    principle:
      'Overusing bright alert boxes creates banner blindness so real breaking-change warnings get missed.',
    actionableFix:
      'Use subtle left-bordered tonal callouts sparingly for warnings, notes, and tips, reserving bold warning hues for destructive gotchas.',
  },
  {
    id: 'arch-docs-prev-next-nav',
    law: 'Docs: Clear Sequential Pagination',
    category: 'archetype',
    archetypes: ['docs'],
    elementKinds: ['footer', 'nav', 'button'],
    auditTags: ['tap-target', 'spacing'],
    principle:
      'Dead-end pages stall onboarding flows when readers finish a guide.',
    actionableFix:
      'End every page with balanced Previous / Next navigation cards showing the destination guide title and subtle directional arrow.',
  },

  // Agency (6)
  {
    id: 'arch-agency-positioning-edge',
    law: 'Agency: Sharp Positioning Statement',
    category: 'archetype',
    archetypes: ['agency'],
    elementKinds: ['hero', 'text'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Generic claims like "We craft digital experiences" make every agency sound interchangeable.',
    actionableFix:
      'Lead with a bold, specific H1 stating niche + transformation, backed by a compact subhead and one high-contrast "Book a discovery call" CTA.',
  },
  {
    id: 'arch-agency-proof-metrics',
    law: 'Agency: Quantified Case Studies',
    category: 'archetype',
    archetypes: ['agency'],
    elementKinds: ['card', 'section'],
    auditTags: ['typography', 'spacing'],
    principle:
      'Buyers hire agencies to de-risk business outcomes, not just buy pretty mockups.',
    actionableFix:
      'Pair bold editorial work previews with 1 crisp metric chip per project (e.g., "+42% activation", "2x pipeline") and client logo.',
  },
  {
    id: 'arch-agency-services-scannable',
    law: 'Agency: 3-4 Focused Capabilities',
    category: 'archetype',
    archetypes: ['agency'],
    elementKinds: ['card', 'container'],
    auditTags: ['spacing'],
    principle:
      'Listing 18 services signals lack of specialty and dilutes authority.',
    actionableFix:
      'Consolidate offerings into 3-4 clear pillars with concise deliverable lines and a calm tonal grid.',
  },
  {
    id: 'arch-agency-editorial-contrast',
    law: 'Agency: High-Impact Scale Contrast',
    category: 'archetype',
    archetypes: ['agency'],
    elementKinds: ['hero', 'text', 'section'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Confident negative space and dramatic display-to-body type contrast convey premium creative direction.',
    actionableFix:
      'Scale hero display text to 3x-4.5x body size with tight tracking, balanced by quiet micro-labels and generous vertical section padding.',
  },
  {
    id: 'arch-agency-process-steps',
    law: 'Agency: Transparent 3-Step Process',
    category: 'archetype',
    archetypes: ['agency'],
    elementKinds: ['section', 'container'],
    auditTags: ['spacing'],
    principle:
      'First-time clients worry about timelines and handoff ambiguity.',
    actionableFix:
      'Add a compact numbered 3-4 step engagement strip (Discover -> Design -> Ship) with expected sprint cadence.',
  },
  {
    id: 'arch-agency-direct-inquiry',
    law: 'Agency: Confident Inquiry Band',
    category: 'archetype',
    archetypes: ['agency'],
    elementKinds: ['footer', 'button', 'form'],
    auditTags: ['tap-target', 'contrast'],
    principle:
      'High-value leads drop off at cluttered multi-page contact funnels.',
    actionableFix:
      'Close with a dedicated high-contrast CTA band featuring availability note, response-time promise, and a concise 3-field inquiry or booking trigger.',
  },
];

// ---------------------------------------------------------------------------
// 3b. 10 Pre-Publish Polish Craft Rules
// ---------------------------------------------------------------------------

export const POLISH_RULES: readonly DesignRule[] = [
  {
    id: 'polish-buttons-one-line',
    law: 'Buttons on One Line',
    category: 'polish',
    elementKinds: ['button', 'link', 'nav'],
    auditTags: ['overflow', 'tap-target'],
    principle:
      'Wrapped button labels break optical balance, inflate header heights, and look unfinished across narrow viewports.',
    actionableFix:
      'Set white-space: nowrap on buttons and nav CTAs, and shorten copy to 1-3 clear words if a label risks wrapping on 375px screens.',
  },
  {
    id: 'polish-full-screens-svh',
    law: 'Full Screens in svh',
    category: 'polish',
    elementKinds: ['section', 'container', 'hero'],
    auditTags: ['overflow'],
    principle:
      'Classic 100vh ignores mobile browser URL bars and clips hero CTAs or footers behind floating chrome.',
    actionableFix:
      'Replace min-height: 100vh / h-screen on hero and shell containers with min-height: 100svh (or min-h-svh) so full-screen frames fit mobile bars cleanly.',
  },
  {
    id: 'polish-no-thin-small-text',
    law: 'No Thin Small Text',
    category: 'polish',
    elementKinds: ['text', 'button', 'badge', 'footer'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Font weights below 400 at sizes under 16px lose stroke density, feather on non-Retina displays, and degrade legibility.',
    actionableFix:
      'Raise font-weight to at least 400 (or 500 on dark surfaces) for all text smaller than 16px; reserve light weights for large display headings.',
  },
  {
    id: 'polish-slashed-zeros-code',
    law: 'Slashed Zeros in Code',
    category: 'polish',
    elementKinds: ['text', 'code', 'table', 'card'],
    auditTags: ['typography'],
    principle:
      'In monospace tokens, IDs, prices, and API keys, plain zeros are easily confused with capital O and shift column width.',
    actionableFix:
      'Apply font-variant-numeric: tabular-nums slashed-zero to code blocks, counters, metrics, and numeric columns so figures align and stay distinct.',
  },
  {
    id: 'polish-tint-shadows-color',
    law: 'Tint Shadows on Color',
    category: 'polish',
    elementKinds: ['card', 'button', 'modal'],
    auditTags: ['contrast'],
    principle:
      'Flat pure-black shadows look muddy and grey on tinted, brand-colored, or warm paper surfaces.',
    actionableFix:
      'Tint box-shadow rgba values toward the underlying surface or brand hue at 8-18% opacity instead of flat black for crisp, natural depth.',
  },
  {
    id: 'polish-hang-quote-marks',
    law: 'Hang Quote Marks',
    category: 'polish',
    elementKinds: ['text', 'card', 'section'],
    auditTags: ['typography'],
    principle:
      'Opening quotation marks inside blockquotes push the first visible letter off the left text axis and disturb vertical alignment.',
    actionableFix:
      'Add hanging-punctuation: first (or subtle negative text-indent) on pull quotes and testimonials so letterforms align flush with headings.',
  },
  {
    id: 'polish-eased-gradients',
    law: 'Eased Gradients',
    category: 'polish',
    elementKinds: ['hero', 'section', 'card', 'container'],
    auditTags: ['contrast'],
    principle:
      'Linear 2-stop gradients create harsh mid-tone seams and noticeable color banding on large hero backdrops and overlays.',
    actionableFix:
      'Use 4-6 eased intermediate color stops following a smooth curve (especially when fading to transparent over photos) to eliminate visible edges.',
  },
  {
    id: 'polish-same-hue-shades',
    law: 'All Shades Same Hue',
    category: 'polish',
    elementKinds: ['container', 'card', 'section', 'text'],
    auditTags: ['contrast'],
    principle:
      'Mixing cool slate greys, neutral greys, and warm stone backgrounds within one interface makes surfaces feel subtly mismatched.',
    actionableFix:
      'Derive all surface, border, and muted text neutrals from one shared hue family tinted gently toward the primary brand color.',
  },
  {
    id: 'polish-fade-overlaps-group',
    law: 'Fade Overlaps as a Group',
    category: 'polish',
    elementKinds: ['card', 'modal', 'container'],
    auditTags: ['contrast'],
    principle:
      'Reducing opacity on a parent with overlapping children causes inner layers to bleed through each other awkwardly.',
    actionableFix:
      'Apply isolation: isolate (or group fading on a dedicated compositing layer) on stacked badges, avatars, and animated cards before changing opacity.',
  },
  {
    id: 'polish-meta-tags-og',
    law: 'Meta Tags + OG Preview',
    category: 'polish',
    elementKinds: ['hero', 'section'],
    auditTags: ['typography'],
    principle:
      'Unconfigured description and OpenGraph tags leave shared links blank or truncated in social feeds, chats, and search results.',
    actionableFix:
      'Add concise <meta name="description">, og:title, og:description, and a 1200x630 og:image in the document <head> (Track B source fix).',
  },
];

// ---------------------------------------------------------------------------
// 3c. 8 UI-Visible SaaS Pattern Rules
// ---------------------------------------------------------------------------

export const SAAS_PATTERN_RULES: readonly DesignRule[] = [
  {
    id: 'saas-optimistic-ui',
    law: 'Optimistic UI Updates',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard'],
    elementKinds: ['button', 'list', 'form', 'card'],
    auditTags: ['tap-target'],
    principle:
      'Waiting on network round-trips for low-risk toggles, likes, or renames makes web apps feel sluggish and disconnected.',
    actionableFix:
      'Update the visible state immediately on click, confirm quietly in the background, and roll back cleanly with an inline retry toast if the request fails.',
  },
  {
    id: 'saas-skeleton-loaders',
    law: 'Skeleton Loaders',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard', 'ecommerce'],
    elementKinds: ['card', 'table', 'list', 'section'],
    auditTags: ['spacing'],
    principle:
      'Generic centered spinners hide incoming layout shape and trigger jarring content shifts once data arrives.',
    actionableFix:
      'Render low-contrast skeleton placeholders matching the exact row height, avatar size, and card geometry of the loaded view.',
  },
  {
    id: 'saas-loading-empty-states',
    law: 'Loading and Empty States',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard', 'docs'],
    elementKinds: ['list', 'table', 'card', 'section'],
    auditTags: ['typography', 'spacing'],
    principle:
      'Blank tables or silent loading frames leave users unsure whether data is missing, broken, or still fetching.',
    actionableFix:
      'Design an explicit empty state with a short explanation, muted illustration or icon, and one clear primary CTA to create or import the first item.',
  },
  {
    id: 'saas-destructive-protection',
    law: 'Destructive Action Protection',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard'],
    elementKinds: ['button', 'modal', 'form'],
    auditTags: ['contrast', 'tap-target'],
    principle:
      'Accidental deletes erode trust faster than any missing feature; destructive controls need unmistakable friction.',
    actionableFix:
      'Separate delete actions from primary CTAs, offer reversible Undo toasts for routine removals, and require explicit confirmation for irreversible deletes.',
  },
  {
    id: 'saas-autosave-indicator',
    law: 'Autosave Indicator',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard'],
    elementKinds: ['form', 'toolbar', 'text'],
    auditTags: ['typography'],
    principle:
      'Users lose confidence editing documents or settings when they cannot tell if changes are saved or still pending.',
    actionableFix:
      'Surface a subtle, steady status label (Saving… / Saved 2s ago / Offline — retrying) in the toolbar or header without shifting surrounding layout.',
  },
  {
    id: 'saas-bulk-actions-bar',
    law: 'Bulk Actions Bar',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard'],
    elementKinds: ['table', 'list', 'toolbar', 'button'],
    auditTags: ['spacing', 'tap-target'],
    principle:
      'Repeating delete, tag, or export actions row by row creates unnecessary fatigue in data-heavy workspaces.',
    actionableFix:
      'Reveal a sticky contextual bulk-actions bar showing the selected count, Clear button, and top batch verbs whenever 2+ rows are checked.',
  },
  {
    id: 'saas-filtering-command-palette',
    law: 'Advanced Data Filtering & Command Palette',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard', 'docs'],
    elementKinds: ['toolbar', 'input', 'nav', 'modal'],
    auditTags: ['spacing', 'typography'],
    principle:
      'Power users expect instant keyboard jumps and composable filters without wading through nested settings pages.',
    actionableFix:
      'Pair scannable filter chips + reset control with a Cmd+K command palette that searches views, records, and quick actions in one surface.',
  },
  {
    id: 'saas-error-recovery-404',
    law: 'Graceful Error Recovery & Custom 404',
    category: 'saas_pattern',
    archetypes: ['saas', 'dashboard', 'docs', 'ecommerce'],
    elementKinds: ['section', 'card', 'button', 'modal'],
    auditTags: ['typography', 'contrast'],
    principle:
      'Raw stack traces or dead-end error pages trap users and make otherwise polished products feel brittle.',
    actionableFix:
      'Replace dead-ends with human-readable cause copy, a direct Retry or Go Home button, and a custom 404 view linking back to key workflows.',
  },
];

// ---------------------------------------------------------------------------
// 3d. 6 UI-Mapped Motion Principles
// ---------------------------------------------------------------------------

export const MOTION_PRINCIPLES: readonly DesignRule[] = [
  {
    id: 'motion-snappy-timing',
    law: 'Snappy Timing',
    category: 'motion',
    elementKinds: ['button', 'modal', 'tooltip', 'nav'],
    auditTags: ['tap-target'],
    principle:
      'UI animations should clarify state change without slowing down users; sluggish transitions feel laggy on repeat visits.',
    actionableFix:
      'Keep micro-interactions (hover, press, toggle) at 120-220ms and drawers/modals at 240-360ms; exit slightly faster than enter.',
  },
  {
    id: 'motion-slow-in-slow-out',
    law: 'Slow In & Slow Out',
    category: 'motion',
    elementKinds: ['modal', 'card', 'button', 'nav'],
    auditTags: ['spacing'],
    principle:
      'Real-world objects accelerate and decelerate naturally; linear easing feels robotic and abrupt for layout motion.',
    actionableFix:
      'Use cubic-bezier(0.22, 1, 0.36, 1) (ease-out) for entrances and cubic-bezier(0.4, 0, 1, 1) (ease-in) for exits; reserve linear for opacity fades or loaders.',
  },
  {
    id: 'motion-staging-focus',
    law: 'Staging the Focus',
    category: 'motion',
    elementKinds: ['modal', 'card', 'hero', 'nav'],
    auditTags: ['contrast'],
    principle:
      'Only one primary region should command motion attention at a time so the eye lands immediately on what changed.',
    actionableFix:
      'Subtly dim or settle background context while elevating the active modal, selected card, or expanded panel; avoid competing simultaneous animations.',
  },
  {
    id: 'motion-follow-through-stagger',
    law: 'Follow-Through & Secondary Action',
    category: 'motion',
    elementKinds: ['list', 'card', 'section'],
    auditTags: ['spacing'],
    principle:
      'Gentle sequential motion guides scanning down lists and grids while preventing a stiff wall-of-content pop.',
    actionableFix:
      'Stagger sibling entrances by 40-60ms capped under 300ms total delay, and keep elements interactive immediately without blocking input.',
  },
  {
    id: 'motion-anticipation-feedback',
    law: 'Anticipation & Exaggerated Feedback',
    category: 'motion',
    elementKinds: ['button', 'card', 'input'],
    auditTags: ['tap-target'],
    principle:
      'Subtle tactile compression before confirmation makes primary buttons and toggles feel responsive and physical.',
    actionableFix:
      'Apply active:scale-[0.97] press response on primary controls paired with a crisp check or subtle pop state on completion.',
  },
  {
    id: 'motion-gpu-only-properties',
    law: '24–60fps GPU-Only Properties',
    category: 'motion',
    elementKinds: ['button', 'card', 'modal', 'nav', 'container'],
    auditTags: ['overflow'],
    principle:
      'Animating transition: all or layout properties (width, height, top, left) forces browser reflows and causes visible frame drops.',
    actionableFix:
      'Replace transition: all and layout-property transitions with GPU-composited transform and opacity (plus color/border-color only when needed).',
  },
];

export const ALL_DESIGN_RULES: readonly DesignRule[] = [
  ...UX_LAW_RULES,
  ...DESIGN_SYSTEM_RULES,
  ...ARCHETYPE_RULES,
  ...POLISH_RULES,
  ...SAAS_PATTERN_RULES,
  ...MOTION_PRINCIPLES,
];

// ---------------------------------------------------------------------------
// 4. 12 Structural Redesign Blueprints
// ---------------------------------------------------------------------------

export const SECTION_BLUEPRINTS: readonly SectionBlueprint[] = [
  {
    id: 'bp-split-hero-visual-proof',
    name: 'Split Hero + Visual Proof',
    archetypes: ['saas', 'agency', 'ecommerce'],
    targetSection: 'hero',
    beforePattern:
      'Centered text-only hero with vague headline, stacked buttons, and no product or outcome visual above the fold.',
    afterStructure:
      'Asymmetric 2-column grid (left: eyebrow + outcome H1 + 2-line subhead + primary/ghost CTA pair + micro trust line; right: framed crisp product UI or flagship visual).',
    layoutSpec:
      'grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center; left spans 6 cols (max-w-xl), right spans 6 cols with aspect-[4/3] framed surface.',
    tailwindHints: [
      'mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 py-20 lg:grid-cols-12',
      'text-4xl font-semibold tracking-tight leading-[1.08] lg:text-6xl',
      'inline-flex min-h-[44px] items-center rounded-xl px-6 py-3 font-medium whitespace-nowrap',
    ],
    citedLaws: ['Visual Hierarchy (F/Z-Pattern)', 'Von Restorff Effect', 'SaaS: Real Product Proof'],
  },
  {
    id: 'bp-proof-first-portfolio-hero',
    name: 'Proof-First Portfolio Hero',
    archetypes: ['portfolio', 'agency'],
    targetSection: 'hero',
    beforePattern:
      'Oversized bio wall or decorative splash screen hiding actual work below the fold.',
    afterStructure:
      'Tight positioning header (name, discipline, 1-line value + availability badge + single CTA) paired immediately with a flagship visual showcase peeking above the fold.',
    layoutSpec:
      'Single-column centered container (max-w-6xl), concise hero header (pt-16 pb-10), followed immediately by a crisp aspect-[16/9] hero case-study frame.',
    tailwindHints: [
      'mx-auto max-w-6xl px-6 pt-16 pb-12',
      'max-w-[58ch] text-base leading-relaxed',
      'mt-10 overflow-hidden rounded-2xl aspect-[16/9]',
    ],
    citedLaws: ['Portfolio: Lead With Proof', 'Modular Type Scale', 'Serial Position Effect'],
  },
  {
    id: 'bp-bento-feature-grid',
    name: 'Bento Feature Grid',
    archetypes: ['saas', 'agency', 'portfolio'],
    targetSection: 'features',
    beforePattern:
      'Monotonous 3x3 grid of identical icon-title-paragraph cards with equal visual weight.',
    afterStructure:
      'Balanced 4-6 tile Bento grid where 1-2 hero capabilities span 2 columns with concise UI previews, paired with compact supporting tiles.',
    layoutSpec:
      'grid-cols-1 md:grid-cols-6 gap-4 lg:gap-5; anchor tiles use md:col-span-4, compact tiles md:col-span-2; consistent 24px card padding and subtle tonal surface.',
    tailwindHints: [
      'grid grid-cols-1 gap-4 md:grid-cols-6 lg:gap-5',
      'rounded-2xl p-6 md:col-span-4',
      'rounded-2xl p-6 md:col-span-2',
    ],
    citedLaws: ["Miller's Law", 'Law of Common Region', 'SaaS: Benefit-Led Bento Features'],
  },
  {
    id: 'bp-anchored-pricing',
    name: '3-Tier Anchored Pricing',
    archetypes: ['saas', 'agency'],
    targetSection: 'pricing',
    beforePattern:
      'Four or more crowded tiers with dense feature matrices and no clear recommended plan.',
    afterStructure:
      'Clean 3-column pricing row (Starter / Pro / Enterprise) with monthly/annual toggle, single highlighted middle tier with accent ring + Recommended badge, tabular prices, and 5-6 concise bullets.',
    layoutSpec:
      'grid-cols-1 md:grid-cols-3 gap-6 items-stretch; full-width CTA anchored at card bottom via flex-col + mt-auto.',
    tailwindHints: [
      'grid grid-cols-1 items-stretch gap-6 md:grid-cols-3',
      'flex flex-col rounded-2xl p-6 ring-2',
      'tabular-nums text-4xl font-semibold tracking-tight',
    ],
    citedLaws: ["Hick's Law", 'Von Restorff Effect', 'SaaS: 3-Tier Anchored Pricing'],
  },
  {
    id: 'bp-social-proof-strip',
    name: 'Social Proof Logo Strip',
    archetypes: ['saas', 'agency', 'portfolio', 'ecommerce'],
    targetSection: 'testimonials',
    beforePattern:
      'Unanchored hero with no credibility cues until deep in the footer.',
    afterStructure:
      'Compact horizontal band directly under the hero showing a muted 1-line trust label above 4-6 monochrome partner logos evenly distributed.',
    layoutSpec:
      'py-10 border-y hairline; flex-wrap items-center justify-center md:justify-between gap-x-10 gap-y-5; logo opacity 60-70% at uniform max-h-7.',
    tailwindHints: [
      'mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-5 px-6 md:justify-between',
      'text-xs font-medium uppercase tracking-wider',
      'h-6 w-auto opacity-65',
    ],
    citedLaws: ['SaaS: Immediate Trust Anchors', 'Aesthetic-Usability Effect', 'Alignment Grid Discipline'],
  },
  {
    id: 'bp-sticky-minimal-navbar',
    name: 'Sticky Minimal Navbar',
    archetypes: ['saas', 'portfolio', 'ecommerce', 'agency', 'docs'],
    targetSection: 'navbar',
    beforePattern:
      'Cluttered multi-row header with 8+ competing links, tall padding, and weak scroll contrast.',
    afterStructure:
      'Single slim 64px sticky bar: brand mark left, 4-5 concise links center, 1 primary action (plus optional quiet secondary) right.',
    layoutSpec:
      'sticky top-0 z-40 h-16 px-6; flex items-center justify-between inside max-w-7xl mx-auto; subtle bottom hairline and solid tonal surface.',
    tailwindHints: [
      'sticky top-0 z-40 h-16 border-b',
      'mx-auto flex h-full max-w-7xl items-center justify-between px-6',
      'inline-flex min-h-[40px] items-center rounded-xl px-4 text-sm font-medium whitespace-nowrap',
    ],
    citedLaws: ["Hick's Law", "Jakob's Law", "Fitts's Law"],
  },
  {
    id: 'bp-product-buy-box',
    name: 'High-Contrast Product Buy Box',
    archetypes: ['ecommerce'],
    targetSection: 'hero',
    beforePattern:
      'Small product photo, buried price, low-contrast variant dropdown, and Add to Cart pushed below the fold.',
    afterStructure:
      '2-column layout pairing a clean aspect-[4/5] product gallery left with a sticky right buy box: breadcrumb, title, star rating, tabular price, pill variants, ≥48px Add to Cart, and shipping reassurance.',
    layoutSpec:
      'grid-cols-1 lg:grid-cols-12 gap-10; gallery spans 7 cols, sticky buy box spans 5 cols with 20px vertical rhythm.',
    tailwindHints: [
      'mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-10 lg:grid-cols-12',
      'lg:sticky lg:top-24 flex flex-col gap-5 lg:col-span-5',
      'min-h-[48px] w-full rounded-xl px-6 py-3 font-semibold',
    ],
    citedLaws: ['E-commerce: Above-Fold Buy Box', "Fitts's Law", 'WCAG AA Contrast'],
  },
  {
    id: 'bp-kpi-header-filter-bar',
    name: 'KPI Dashboard Header + Filter Bar',
    archetypes: ['dashboard'],
    targetSection: 'hero',
    beforePattern:
      'Controls scattered across disconnected rows above mismatched giant metric tiles.',
    afterStructure:
      'Crisp single-row page header (title + subtitle left, date range + search + primary action right) above a tight 4-column equal-height KPI strip using tabular numerals and semantic delta chips.',
    layoutSpec:
      'Header flex-wrap gap-3 justify-between mb-6; KPI grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4.',
    tailwindHints: [
      'mb-6 flex flex-wrap items-center justify-between gap-3',
      'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4',
      'tabular-nums text-2xl font-semibold tracking-tight',
    ],
    citedLaws: ['Dashboard: Inverted Pyramid KPIs', 'Dashboard: Unified Filter Header', 'Dashboard: Tabular Numerals & Alignment'],
  },
  {
    id: 'bp-clean-single-col-form',
    name: 'Clean Single-Column Form',
    archetypes: ['saas', 'ecommerce', 'agency', 'portfolio'],
    targetSection: 'content',
    beforePattern:
      'Multi-column field maze with ambiguous placeholders instead of labels and cramped submit buttons.',
    afterStructure:
      'Focused single-column form (max-w-lg) with visible top-aligned labels, clear helper/error copy, 44px inputs, grouped related fields, and one full-width verb-first submit button.',
    layoutSpec:
      'max-w-lg mx-auto w-full flex flex-col gap-5; label-to-input gap-1.5; distinct focus-visible ring on all controls.',
    tailwindHints: [
      'mx-auto flex w-full max-w-lg flex-col gap-5',
      'min-h-[44px] w-full rounded-xl px-3.5 py-2.5 focus-visible:ring-2',
      'min-h-[44px] w-full rounded-xl px-5 py-3 font-medium',
    ],
    citedLaws: ['Law of Proximity', "Fitts's Law", 'Focus-Visible Rings'],
  },
  {
    id: 'bp-scannable-docs-toc',
    name: 'Scannable Docs Layout with Sticky TOC',
    archetypes: ['docs'],
    targetSection: 'content',
    beforePattern:
      'Full-width wall of documentation text spanning >120 characters with no section jumps or copy affordances.',
    afterStructure:
      'Balanced 3-zone grid: compact left sidebar nav, centered max-w-[68ch] article with clear heading anchors and scrollable code blocks, plus sticky right "On this page" TOC.',
    layoutSpec:
      'grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_200px] gap-8 max-w-7xl mx-auto px-6.',
    tailwindHints: [
      'mx-auto grid max-w-7xl grid-cols-1 gap-8 px-6 lg:grid-cols-[240px_minmax(0,1fr)_200px]',
      'min-w-0 max-w-[68ch] leading-relaxed',
      'hidden lg:block sticky top-20 self-start text-sm',
    ],
    citedLaws: ['Docs: Clear Reading Column + Sticky TOC', '45-75ch Reading Measure', 'Zero Mobile Overflow'],
  },
  {
    id: 'bp-case-study-visual-card',
    name: 'Case-Study Visual Proof Card',
    archetypes: ['portfolio', 'agency'],
    targetSection: 'projects',
    beforePattern:
      'Tiny text-heavy project boxes with inconsistent thumbnail ratios and vague descriptions.',
    afterStructure:
      'Breathable 2-column showcase of editorial cards: uniform aspect-[16/10] image frame with crisp hover lift, project title, concise role/year tag, and 1-line quantified outcome.',
    layoutSpec:
      'grid-cols-1 md:grid-cols-2 gap-8; card strictly limited to 4 information units with shared horizontal edge alignment.',
    tailwindHints: [
      'grid grid-cols-1 gap-8 md:grid-cols-2',
      'overflow-hidden rounded-2xl aspect-[16/10]',
      'mt-4 flex items-baseline justify-between gap-4',
    ],
    citedLaws: ['Portfolio: Outcome-Driven Cards', 'Card Density Limits', 'Aesthetic-Usability Effect'],
  },
  {
    id: 'bp-focused-footer-cta',
    name: 'Focused Footer CTA Band',
    archetypes: ['saas', 'agency', 'portfolio', 'ecommerce', 'docs'],
    targetSection: 'footer',
    beforePattern:
      'Page abruptly ends in a massive link dump with no clear closing next step.',
    afterStructure:
      'Dedicated high-contrast closing CTA band (concise outcome headline, 1-line reassurance, single dominant button) placed directly above a clean structured footer grid.',
    layoutSpec:
      'max-w-5xl mx-auto rounded-3xl px-8 py-14 text-center flex flex-col items-center gap-5; minimal 3-4 column footer beneath.',
    tailwindHints: [
      'mx-auto flex max-w-5xl flex-col items-center gap-5 rounded-3xl px-8 py-14 text-center',
      'text-3xl font-semibold tracking-tight lg:text-4xl',
      'inline-flex min-h-[48px] items-center rounded-xl px-7 py-3 font-medium whitespace-nowrap',
    ],
    citedLaws: ['Serial Position Effect', 'Von Restorff Effect', 'Verb-First CTA Microcopy'],
  },
];

// ---------------------------------------------------------------------------
// 5. Local Mini-RAG Retriever (< 2ms, zero network)
// ---------------------------------------------------------------------------

function normalizeTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((t) => t.length >= 3);
}

function normalizeAuditTag(tag: string): string {
  const t = tag.toLowerCase().trim();
  if (t.includes('contrast') || t.includes('wcag') || t.includes('a11y')) return 'contrast';
  if (t.includes('overflow') || t.includes('scroll') || t.includes('clip')) return 'overflow';
  if (t.includes('type') || t.includes('font') || t.includes('heading') || t.includes('h1')) {
    return 'typography';
  }
  if (t.includes('tap') || t.includes('touch') || t.includes('target') || t.includes('hit')) {
    return 'tap-target';
  }
  if (t.includes('space') || t.includes('spacing') || t.includes('pad') || t.includes('gap')) {
    return 'spacing';
  }
  return t;
}

function scoreRule(
  rule: DesignRule,
  archetype: WebsiteArchetype,
  auditTags: Set<string>,
  elementKind: string,
  promptTokens: Set<string>,
  polishPivot: boolean
): number {
  let score = 0;

  // Archetype match
  if (rule.category === 'archetype') {
    if (rule.archetypes?.includes(archetype)) score += 6;
    else return -1; // Never surface another archetype's private playbook rules
  } else if (rule.archetypes?.includes(archetype)) {
    score += 3;
  }

  // Boost SaaS patterns on SaaS / dashboard sites without crowding out core audit fixes or polish pivots
  if (
    rule.category === 'saas_pattern' &&
    (archetype === 'saas' || archetype === 'dashboard')
  ) {
    if (!polishPivot && auditTags.size === 0) {
      score += 4.5;
    } else if (auditTags.size > 0) {
      score += 1;
    }
  }

  // High-score / polish mode auto-pivot: prioritize micro-craft polish + motion rules
  if (polishPivot) {
    if (rule.category === 'polish') score += 9;
    else if (rule.category === 'motion') score += 7.5;
  }

  // Audit tag match (highest practical leverage for real site fixes)
  if (rule.auditTags && auditTags.size > 0) {
    let tagHits = 0;
    for (const tag of rule.auditTags) {
      if (auditTags.has(tag)) tagHits++;
    }
    if (tagHits > 0) {
      score += tagHits * 7;
      // Reward focused single-purpose core rules (e.g., WCAG AA Contrast, Zero Mobile Overflow)
      if (rule.auditTags.length === 1 && rule.category !== 'archetype') {
        score += 6;
      }
    }
  }

  // Element kind match
  if (elementKind && rule.elementKinds?.includes(elementKind)) {
    score += 3;
  }

  // Keyword match from prompt
  if (promptTokens.size > 0) {
    const haystack = `${rule.law} ${rule.principle} ${rule.actionableFix}`.toLowerCase();
    let keywordHits = 0;
    for (const tok of promptTokens) {
      if (haystack.includes(tok)) {
        keywordHits++;
        if (keywordHits >= 4) break;
      }
    }
    score += keywordHits * 2;
  }

  // Slight baseline preference for core UX laws when ties occur
  if (rule.category === 'ux_law') score += 0.5;
  if (rule.category === 'design_system') score += 0.25;

  return score;
}

function scoreBlueprint(
  bp: SectionBlueprint,
  archetype: WebsiteArchetype,
  auditTags: Set<string>,
  elementKind: string,
  promptTokens: Set<string>
): number {
  let score = 0;
  if (bp.archetypes.includes(archetype)) score += 6;
  if (elementKind && bp.targetSection === elementKind) score += 4;

  const haystack =
    `${bp.name} ${bp.targetSection} ${bp.beforePattern} ${bp.afterStructure} ${bp.citedLaws.join(' ')}`.toLowerCase();

  for (const tag of auditTags) {
    if (haystack.includes(tag)) score += 2;
  }

  if (promptTokens.size > 0) {
    let hits = 0;
    for (const tok of promptTokens) {
      if (haystack.includes(tok)) {
        hits++;
        if (hits >= 4) break;
      }
    }
    score += hits * 3;
  }

  return score;
}

/**
 * Selects the most relevant UX laws, design system rules, archetype playbook rules,
 * polish/motion craft rules, SaaS patterns, and structural section blueprints.
 */
export function selectRelevantDesignRules(input: DesignRuleQuery): DesignKnowledgeSelection {
  const maxRules = Math.max(1, Math.min(20, input.maxRules ?? 7));
  const maxBlueprints = Math.max(0, Math.min(6, input.maxBlueprints ?? 2));
  const auditTags = new Set((input.auditTags ?? []).map(normalizeAuditTag).filter(Boolean));
  const elementKind = (input.elementKind ?? '').toLowerCase().trim();
  const promptTokens = new Set(normalizeTokens(input.userPrompt ?? ''));
  const polishPivot =
    input.mode === 'polish' ||
    (input.auditScore !== null &&
      input.auditScore !== undefined &&
      input.auditScore >= 85 &&
      auditTags.size === 0);

  const scoredRules = ALL_DESIGN_RULES.map((rule, idx) => ({
    rule,
    idx,
    score: scoreRule(rule, input.archetype, auditTags, elementKind, promptTokens, polishPivot),
  }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  // Guarantee top coverage for each requested audit tag so multiple defects stay balanced
  const rules: DesignRule[] = [];
  const chosenIds = new Set<string>();
  for (const tag of auditTags) {
    if (rules.length >= maxRules) break;
    const match = scoredRules.find(
      (entry) => !chosenIds.has(entry.rule.id) && entry.rule.auditTags?.includes(tag)
    );
    if (match) {
      chosenIds.add(match.rule.id);
      rules.push(match.rule);
    }
  }
  // During polish pivot, ensure at least 1 motion rule appears alongside polish craft rules
  if (polishPivot && maxRules >= 2 && !rules.some((r) => r.category === 'motion')) {
    const topMotion = scoredRules.find(
      (entry) => !chosenIds.has(entry.rule.id) && entry.rule.category === 'motion'
    );
    if (topMotion) {
      chosenIds.add(topMotion.rule.id);
      rules.push(topMotion.rule);
    }
  }
  for (const entry of scoredRules) {
    if (rules.length >= maxRules) break;
    if (chosenIds.has(entry.rule.id)) continue;
    chosenIds.add(entry.rule.id);
    rules.push(entry.rule);
  }
  // Keep final order sorted by descending relevance score
  const scoreById = new Map(scoredRules.map((e) => [e.rule.id, e.score]));
  rules.sort((a, b) => (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0));

  const blueprints: SectionBlueprint[] =
    maxBlueprints === 0
      ? []
      : SECTION_BLUEPRINTS.map((bp, idx) => ({
          bp,
          idx,
          score: scoreBlueprint(bp, input.archetype, auditTags, elementKind, promptTokens),
        }))
          .filter((e) => e.bp.archetypes.includes(input.archetype))
          .sort((a, b) => b.score - a.score || a.idx - b.idx)
          .slice(0, maxBlueprints)
          .map((e) => e.bp);

  return { rules, blueprints };
}

/**
 * Serializes retrieved rules + blueprints into a compact (~400-600 token)
 * system-prompt block citing each rule's `law` name.
 */
export function formatKnowledgePromptBlock(selection: DesignKnowledgeSelection): string {
  const lines: string[] = ['## Design Knowledge Grounding (cite laws by name)'];

  if (selection.rules.length > 0) {
    lines.push('### Priority Rules');
    for (const r of selection.rules) {
      lines.push(`- **${r.law}**: ${r.actionableFix}`);
    }
  }

  if (selection.blueprints.length > 0) {
    lines.push('### Recommended Structural Blueprints');
    for (const bp of selection.blueprints) {
      const laws = bp.citedLaws.length > 0 ? ` [Laws: ${bp.citedLaws.join(', ')}]` : '';
      lines.push(`- **${bp.name}** (${bp.targetSection}): ${bp.afterStructure}${laws}`);
    }
  }

  return lines.join('\n');
}
