import { mediaSrc } from '@/lib/media'
import { useSiteContent } from '@/context/SiteContentContext'

type ShoppingBagIconProps = {
  className?: string
  /** Show store logo on the bag face. */
  showLogo?: boolean
  /** Accessible label; decorative by default. */
  title?: string
}

/** Branded white paper shopping bag (inline SVG). */
export function ShoppingBagIcon({
  className = '',
  showLogo = true,
  title,
}: ShoppingBagIconProps) {
  const { branding } = useSiteContent()
  const logo = branding.logoUrl ? mediaSrc(branding.logoUrl) : ''

  return (
    <svg
      viewBox="0 0 120 140"
      className={className}
      role={title ? 'img' : 'presentation'}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      {/* Handles */}
      <path
        d="M38 42 C38 18 82 18 82 42"
        fill="none"
        stroke="#c8c2ba"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M42 42 C42 24 78 24 78 42"
        fill="none"
        stroke="#e8e4de"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Bag body */}
      <path
        d="M22 44 L98 44 L92 128 C91.4 132 88 134 84 134 L36 134 C32 134 28.6 132 28 128 Z"
        fill="#ffffff"
        stroke="#ddd8d1"
        strokeWidth="2"
      />
      {/* Soft fold shadow */}
      <path d="M22 44 L98 44 L96 56 L24 56 Z" fill="#f4f1ec" opacity="0.9" />
      {/* Side crease */}
      <path d="M30 56 L34 128" fill="none" stroke="#eeeae4" strokeWidth="1.5" />
      <path d="M90 56 L86 128" fill="none" stroke="#eeeae4" strokeWidth="1.5" />
      {/* Logo plate */}
      {showLogo && logo ? (
        <image href={logo} x="40" y="72" width="40" height="28" preserveAspectRatio="xMidYMid meet" opacity="0.85" />
      ) : (
        <text
          x="60"
          y="92"
          textAnchor="middle"
          fill="#161616"
          fontSize="9"
          fontFamily="Georgia, serif"
          letterSpacing="1.5"
          opacity="0.55"
        >
          BAG
        </text>
      )}
    </svg>
  )
}
