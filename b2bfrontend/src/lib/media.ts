const API_URL = (import.meta.env.VITE_B2B_API_URL || '/api').replace(/\/$/, '')

export function mediaSrc(src: string | undefined | null) {
  if (!src) return ''
  if (/^https?:\/\//i.test(src) || src.startsWith('data:')) return src
  if (src.startsWith('/api/')) {
    if (API_URL === '/api') return src
    return `${API_URL}${src.slice('/api'.length)}`
  }
  return src
}
