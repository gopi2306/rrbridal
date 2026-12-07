import type { Category } from '@/types'

/** Static taxonomy aligned with live Mongo category names (slugified keys). */
export const categories: Category[] = [
  {
    id: 'half-saree',
    title: 'Traditional Half Saree',
    href: '/half-saree',
    image: '/images/categories/half-saree.png',
    description: 'Traditional half saree and langa voni sets for wholesale.',
    children: [
      { label: 'Set of 4', href: '/half-saree/set-of-4' },
      { label: 'Half Saree', href: '/half-saree/half-saree' },
    ],
  },
  {
    id: 'kurti-top',
    title: 'Trendy Kurti Top',
    href: '/kurti-top',
    image: '/images/categories/kurti-top.png',
    description: 'Trendy kurti tops for everyday and festive retail.',
    children: [],
  },
  {
    id: 'party-wear-suits',
    title: 'Party Wear Suits',
    href: '/party-wear-suits',
    image: '/images/categories/party-wear-suits.png',
    description: 'Embellished party wear suits for occasions and celebrations.',
    children: [
      { label: '3 Pcs', href: '/party-wear-suits/3pcs' },
      { label: '2 Pcs', href: '/party-wear-suits/2pcs' },
      { label: 'Garara', href: '/party-wear-suits/garara' },
      { label: 'Anarkali', href: '/party-wear-suits/anarkali' },
      { label: 'Sherwani', href: '/party-wear-suits/sherwani' },
      { label: 'Feeding 2 Pcs', href: '/party-wear-suits/feeding-2pcs' },
    ],
  },
  {
    id: 'daily-wear-suits',
    title: 'Daily Wear Suits',
    href: '/daily-wear-suits',
    image: '/images/categories/daily-wear-suits.png',
    description: 'Comfortable daily wear suits for everyday wholesale stock.',
    children: [
      { label: '3 Pcs', href: '/daily-wear-suits/3pcs' },
      { label: '2 Pcs', href: '/daily-wear-suits/2pcs' },
      { label: 'Garara', href: '/daily-wear-suits/garara' },
      { label: 'Anarkali', href: '/daily-wear-suits/anarkali' },
    ],
  },
  {
    id: 'party-wear-frocks',
    title: 'Party Wear Frocks',
    href: '/party-wear-frocks',
    image: '/images/categories/party-wear-frocks.png',
    description: 'Statement party frocks and gowns for festive collections.',
    children: [
      { label: 'Umbrella Frocks', href: '/party-wear-frocks/umbrella-frocks' },
      { label: 'Straight Cut Tops', href: '/party-wear-frocks/stright-cut-tops' },
      { label: 'Anarkali Party Wear', href: '/party-wear-frocks/anarkali-party-wear' },
    ],
  },
  {
    id: 'daily-wear-frocks',
    title: 'Daily Wear Frocks',
    href: '/daily-wear-frocks',
    image: '/images/categories/daily-wear-frocks.png',
    description: 'Easy daily wear frocks for regular retail rotations.',
    children: [
      { label: 'Umbrella Frocks', href: '/daily-wear-frocks/umbrella-frocks' },
      { label: 'Straight Cut Tops', href: '/daily-wear-frocks/stright-cut-tops' },
    ],
  },
]

function compactKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Resolve a category banner image from a live or static category key / name. */
export function getCategoryImage(key: string, fallbackIndex = 0): string {
  const normalized = key.toLowerCase().trim()
  const compact = compactKey(key)
  const match =
    categories.find((c) => c.id === normalized) ||
    categories.find((c) => compactKey(c.id) === compact) ||
    categories.find((c) => compactKey(c.title) === compact) ||
    categories.find((c) => compact.includes(compactKey(c.id)) || compactKey(c.id).includes(compact))
  if (match) return match.image
  return categories[fallbackIndex % categories.length]?.image ?? '/images/banners/banner-01.webp'
}
