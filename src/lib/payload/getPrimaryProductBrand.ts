import type { Product } from '@/payload-types'

export const getPrimaryProductBrand = (brands: Product['brand']) => {
  const primary = brands?.[0]
  return typeof primary === 'object' ? primary : null
}
