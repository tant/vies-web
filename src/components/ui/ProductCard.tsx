import Link from 'next/link'
import Image from 'next/image'
import type { Product, Category, Media as MediaType } from '@/payload-types'
import { Media } from './Media'

// Simplified interface for pre-processed product data (used by client components)
export interface ProductCardData {
  name: string
  slug: string
  categories?: (number | Pick<Category, 'id' | 'name' | 'parent'>)[] | null
  sku?: string | null
  brand?: { name: string } | null
  image?: { url: string; alt?: string } | null
}

export interface ProductCardProps {
  product: Product | ProductCardData
  locale: string
  priority?: boolean
}

// Type guard to check if product is full Product type
function isFullProduct(product: Product | ProductCardData): product is Product {
  return 'images' in product
}

export function ProductCard({ product, locale, priority = false }: ProductCardProps) {
  let firstMediaImage: MediaType | null = null
  let preProcessedImageUrl: string | null = null
  const imageAlt: string = product.name

  if (isFullProduct(product)) {
    // Full Product type - extract from nested structures
    const firstImage = product.images?.[0]?.image
    if (typeof firstImage === 'object' && firstImage) {
      firstMediaImage = firstImage
    }
  } else {
    // Pre-processed ProductCardData - use directly
    preProcessedImageUrl = product.image?.url ?? null
  }

  const isEnglish = locale === 'en'
  const category = product.categories?.find(
    (category) => typeof category === 'object' && category !== null && !category.parent,
  )
  const categoryName =
    (typeof category === 'object' && category?.name?.trim()) ||
    (isEnglish ? 'Uncategorized' : 'Chưa phân loại')
  const sku = product.sku?.trim() || ''
  let displayName = product.name || ''
  if (sku) {
    const escapedSku = sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // SKU boundaries include technical-code joiners to preserve near matches.
    displayName = displayName.replace(
      new RegExp(`(?<![\\p{L}\\p{N}_./-])${escapedSku}(?![\\p{L}\\p{N}_./-])`, 'giu'),
      '',
    )
  }
  displayName =
    displayName.replace(/\s+/g, ' ').trim() ||
    (isEnglish ? 'Product being updated' : 'Sản phẩm đang cập nhật')

  return (
    <article className="bg-surface p-md rounded-lg border border-border overflow-hidden group hover:border-primary transition-colors duration-200">
      <Link href={`/${locale}/product/${product.slug}`} className="block h-full rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
        {/* Image */}
        <div className="aspect-[4/3] rounded-md bg-bg-alt flex items-center justify-center relative overflow-hidden">
          {firstMediaImage ? (
            <Media
              resource={firstMediaImage}
              width={400}
              height={300}
              preferredSize="thumbnail"
              className="w-full h-full object-contain"
              alt={imageAlt}
              priority={priority}
            />
          ) : preProcessedImageUrl ? (
            <Image
              src={preProcessedImageUrl}
              alt={imageAlt}
              width={400}
              height={300}
              className="w-full h-full object-contain"
              priority={priority}
            />
          ) : (
            <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center">
              <PlaceholderIcon className="w-8 h-8 text-gray-400" />
            </div>
          )}
        </div>

        {/* Content */}
        <div className="pt-md">
          <p className="text-sm text-text-muted leading-normal mb-sm">{categoryName}</p>
          <h3 className="text-3xl font-bold text-primary leading-tight tracking-tight mb-sm [overflow-wrap:anywhere]">
            {sku || (isEnglish ? 'Being updated' : 'Đang cập nhật')}
          </h3>
          <p className="text-base font-normal text-text leading-relaxed [overflow-wrap:anywhere]">
            {displayName}
          </p>
        </div>
      </Link>
    </article>
  )
}

function PlaceholderIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  )
}
