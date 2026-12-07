export const FLORAL = '/images/decor/floral-corner.jpg'

/** Thin pink rule with a small flower in the middle, shown under the logo. */
export function Ornament() {
  return (
    <div className="mx-auto mt-3 flex w-full max-w-xs items-center gap-3" aria-hidden="true">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-brand/50" />
      <svg viewBox="0 0 48 16" className="h-4 w-12">
        <circle cx="7" cy="8" r="1.6" fill="#b8860b" opacity="0.8" />
        <circle cx="41" cy="8" r="1.6" fill="#b8860b" opacity="0.8" />
        <g transform="translate(24 8)">
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} rx="2.4" ry="4.2" cy="-3.8" fill="#ec2a93" transform={`rotate(${angle})`} />
          ))}
          <circle r="2" fill="#fde68a" />
        </g>
      </svg>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-brand/50" />
    </div>
  )
}

function Flower({
  petals,
  rx,
  ry,
  core = 4,
  fill = '#ec2a93',
  coreFill = '#b8860b',
  opacity = 0.35,
}: {
  petals: number
  rx: number
  ry: number
  core?: number
  fill?: string
  coreFill?: string
  opacity?: number
}) {
  const step = 360 / petals
  return (
    <g opacity={opacity}>
      {Array.from({ length: petals }, (_, i) => (
        <ellipse
          key={i}
          rx={rx}
          ry={ry}
          cy={-ry * 0.85}
          fill={fill}
          transform={`rotate(${i * step})`}
        />
      ))}
      <circle r={core} fill={coreFill} />
      <circle r={core * 0.4} fill="#fde68a" opacity="0.9" />
    </g>
  )
}

function Leaf({ opacity = 0.25 }: { opacity?: number }) {
  return (
    <path
      d="M0 0c6-10 16-16 26-16-2 10-10 20-26 28 4-8 4-16 0-12Z"
      fill="#5f8f62"
      opacity={opacity}
    />
  )
}

/** Cluster of blooms with mixed low / medium opacity. */
function BloomCluster({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 180" className={className} fill="none" aria-hidden>
      {/* Soft stems */}
      <path d="M28 160C48 120 78 88 118 66" stroke="#ec2a93" strokeWidth="1.2" strokeLinecap="round" opacity="0.18" />
      <path d="M44 168C66 130 102 96 142 78" stroke="#b8860b" strokeWidth="1" strokeLinecap="round" opacity="0.22" />
      <path d="M20 148C40 112 70 84 104 68" stroke="#5f8f62" strokeWidth="1" strokeLinecap="round" opacity="0.16" />

      {/* Leaves — low opacity */}
      <g transform="translate(52 118) rotate(-28)">
        <Leaf opacity={0.18} />
      </g>
      <g transform="translate(78 96) rotate(18) scale(0.85)">
        <Leaf opacity={0.14} />
      </g>
      <g transform="translate(98 128) rotate(-50) scale(0.7)">
        <Leaf opacity={0.2} />
      </g>

      {/* Background blooms — very low */}
      <g transform="translate(56 138)">
        <Flower petals={6} rx={5} ry={10} core={3} fill="#ec2a93" opacity={0.12} />
      </g>
      <g transform="translate(132 118)">
        <Flower petals={5} rx={4.5} ry={9} core={2.8} fill="#c41775" opacity={0.1} />
      </g>
      <g transform="translate(40 96)">
        <Flower petals={8} rx={4} ry={8} core={2.5} fill="#ec2a93" opacity={0.14} />
      </g>

      {/* Mid blooms — medium opacity */}
      <g transform="translate(92 108)">
        <Flower petals={6} rx={6} ry={12} core={3.5} fill="#ec2a93" opacity={0.28} />
      </g>
      <g transform="translate(118 78)">
        <Flower petals={8} rx={7} ry={13} core={4} fill="#c41775" opacity={0.32} />
      </g>
      <g transform="translate(68 72)">
        <Flower petals={5} rx={5.5} ry={11} core={3.2} fill="#ec2a93" opacity={0.24} />
      </g>

      {/* Accent bloom — slightly stronger */}
      <g transform="translate(138 52)">
        <Flower petals={8} rx={8} ry={15} core={4.5} fill="#ec2a93" opacity={0.4} />
      </g>
      <g transform="translate(108 48)">
        <Flower petals={6} rx={5} ry={10} core={3} fill="#b8860b" coreFill="#ec2a93" opacity={0.22} />
      </g>

      {/* Tiny buds — low */}
      <g transform="translate(150 92)">
        <Flower petals={5} rx={3} ry={6} core={2} fill="#ec2a93" opacity={0.16} />
      </g>
      <g transform="translate(86 54)">
        <Flower petals={6} rx={3.5} ry={7} core={2.2} fill="#c41775" opacity={0.18} />
      </g>
    </svg>
  )
}

type FloralAccentProps = {
  tone?: 'light' | 'dark'
  /** `bar` for slim header; `panel` for footer corners. */
  variant?: 'bar' | 'panel'
  className?: string
}

/**
 * Layered floral accents with mixed low / medium opacity blooms.
 */
export function FloralAccent({ tone = 'light', variant = 'panel', className = '' }: FloralAccentProps) {
  const wash = tone === 'dark' ? 'opacity-90' : 'opacity-85'

  if (variant === 'bar') {
    return (
      <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
        <div className={`absolute -left-2 -bottom-3 ${wash}`}>
          <BloomCluster className="h-[5.5rem] w-[5.5rem] sm:h-28 sm:w-28" />
        </div>
        <div className={`absolute -right-2 -bottom-3 -scale-x-100 ${wash}`}>
          <BloomCluster className="h-[5.5rem] w-[5.5rem] sm:h-28 sm:w-28" />
        </div>
        <div className="absolute inset-x-0 bottom-0 mx-auto h-px w-[min(46%,20rem)] bg-gradient-to-r from-transparent via-brand/20 to-transparent" />
      </div>
    )
  }

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <div className={`absolute -left-4 -top-4 ${wash}`}>
        <BloomCluster className="h-40 w-40 sm:h-52 sm:w-52 lg:h-60 lg:w-60" />
      </div>
      <div className={`absolute -bottom-4 -right-4 rotate-180 ${wash}`}>
        <BloomCluster className="h-40 w-40 sm:h-52 sm:w-52 lg:h-60 lg:w-60" />
      </div>
      <div className={`absolute -right-2 top-1/3 -scale-x-100 ${wash} opacity-40`}>
        <BloomCluster className="h-28 w-28 sm:h-36 sm:w-36" />
      </div>
      <div className={`absolute -left-2 bottom-1/4 ${wash} opacity-35`}>
        <BloomCluster className="h-24 w-24 sm:h-32 sm:w-32" />
      </div>
    </div>
  )
}

/**
 * Real floral corner photography (white background) blended with
 * `mix-blend-multiply` so the white drops out on any light page colour.
 */
export function AccessDecor() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <img
        src={FLORAL}
        alt=""
        className="absolute -left-2 -top-2 w-[15rem] select-none mix-blend-multiply sm:w-[22rem] lg:w-[30rem]"
        draggable={false}
      />
      <img
        src={FLORAL}
        alt=""
        className="absolute -bottom-2 -right-2 w-[15rem] rotate-180 select-none mix-blend-multiply sm:w-[22rem] lg:w-[30rem]"
        draggable={false}
      />
    </div>
  )
}
