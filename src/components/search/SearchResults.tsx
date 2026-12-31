'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { ProductCard } from '@/components/ui/ProductCard'
import type { SearchPageData } from '@/lib/payload/searchProducts'
import { LoadingSpinner } from '@/components/layout/icons'
import { cn } from '@/lib/utils'

interface SearchResultsProps {
  initialPage: SearchPageData
  query: string
  locale: string
}

export function SearchResults({
  initialPage,
  query,
  locale,
}: SearchResultsProps) {
  const t = useTranslations('common')
  const [results, setResults] = useState(initialPage.results)
  const [nextPage, setNextPage] = useState(initialPage.hasNextPage ? initialPage.nextPage : null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(false)

  const loadMore = async () => {
    if (isLoading || nextPage === null) return

    setIsLoading(true)
    setError(false)
    try {
      const res = await fetch(
        `/api/search-page?q=${encodeURIComponent(query)}&page=${nextPage}&locale=${locale}`
      )
      if (!res.ok) {
        throw new Error('Failed to fetch')
      }
      const data: SearchPageData = await res.json()
      setResults((prev) => [...prev, ...data.results])
      setNextPage(data.hasNextPage ? data.nextPage : null)
    } catch {
      setError(true)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      {/* Product Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {results.map((product) => (
          <ProductCard key={product.id} product={product} locale={locale} />
        ))}
      </div>

      {/* Error message */}
      {error && (
        <div className="mt-4 text-center text-red-600 text-sm">
          {t('noResults')}
        </div>
      )}

      {/* Load More Button */}
      {nextPage !== null && (
        <div className="mt-8 flex justify-center">
          <Button
            variant="outline"
            size="lg"
            onClick={loadMore}
            disabled={isLoading}
            className={cn(isLoading && 'opacity-70')}
          >
            {isLoading ? (
              <>
                <LoadingSpinner className="w-4 h-4 mr-2" />
                {t('loading')}
              </>
            ) : (
              t('loadMore')
            )}
          </Button>
        </div>
      )}
    </>
  )
}
