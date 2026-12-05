const FLORAL = '/images/decor/floral-corner.jpg'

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
