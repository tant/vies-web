import { revalidateTag } from 'next/cache'
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, GlobalAfterChangeHook } from 'payload'

// revalidateTag only works inside a Next.js request/render context. When Payload
// runs outside one (e.g. the seed script or other standalone tooling), Next throws
// "Invariant: static generation store missing". Swallow that so writes still succeed —
// follow the catalog cache refresh steps in DEPLOYMENT.md after out-of-band writes.
const safeRevalidateTag = (tag: string, profile: string | { expire: number } = 'default') => {
  try {
    revalidateTag(tag, profile)
  } catch {
    // no request context (seed/CLI) — nothing to revalidate
  }
}

export const revalidateHomeData: CollectionAfterChangeHook & CollectionAfterDeleteHook = ({ doc }) => {
  safeRevalidateTag('home-data', { expire: 0 })
  safeRevalidateTag('product-filters', { expire: 0 })
  return doc
}

export const revalidateLayoutData: GlobalAfterChangeHook = ({ doc }) => {
  safeRevalidateTag('layout-data')
  return doc
}
