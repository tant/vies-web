import { getTranslations } from 'next-intl/server'
import { getSearchLocale, getSearchPage, normalizeSearchQuery } from '@/lib/payload/searchProducts'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { SearchBar } from '@/components/ui/SearchBar'
import { SearchResults } from '@/components/search/SearchResults'
import { SearchIcon, PhoneIcon } from '@/components/layout/icons'
import { formatTelHref } from '@/lib/utils'
import { getDefaultOgImage } from '@/lib/seo/getDefaultOgImage'

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ q?: string | string[] }>
}

export async function generateMetadata({ params, searchParams }: Props) {
  const locale = getSearchLocale((await params).locale)
  const { q } = await searchParams
  const query = normalizeSearchQuery(q)
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://vies.com.vn'

  const tMeta = await getTranslations({ locale, namespace: 'meta' })
  const baseTitle = tMeta('searchTitle')
  const title = query ? `${baseTitle}: ${query}` : baseTitle
  const description = tMeta('searchDescription')

  return {
    title,
    description,
    alternates: {
      canonical: `${siteUrl}/${locale}/search`,
    },
    openGraph: {
      title: baseTitle,
      description,
      type: 'website',
      images: [{ url: getDefaultOgImage() }],
    },
  }
}

export default async function SearchPage({ params, searchParams }: Props) {
  const locale = getSearchLocale((await params).locale)
  const { q } = await searchParams
  const query = normalizeSearchQuery(q)
  const tSearch = await getTranslations({ locale, namespace: 'search' })
  const tNav = await getTranslations({ locale, namespace: 'nav' })

  const consultPhone = '0908748304'
  const products = await getSearchPage(query, locale)

  return (
    <>
      {/* Breadcrumb */}
      <Breadcrumb items={[{ label: tNav('breadcrumb.search') }]} />

      {/* Header with SearchBar */}
      <div className="bg-primary text-white py-8 md:py-12">
        <div className="container mx-auto px-4">
          <h1 className="text-2xl md:text-3xl font-bold mb-6">
            {tNav('breadcrumb.search')}
          </h1>
          <div className="max-w-2xl">
            <SearchBar variant="hero" consultPhone={consultPhone} />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="container mx-auto px-4 py-8 md:py-12">
        {query ? (
          <>
            {/* Results count */}
            <p className="text-gray-600 mb-6">
              {tSearch('resultsCount', { count: products.totalDocs, query })}
            </p>

            {products.results.length === 0 ? (
              /* No results found */
              <div className="bg-white rounded-xl shadow-sm p-12 text-center">
                <SearchIcon className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-700 font-medium mb-2">
                  {tSearch('noResults')}
                </p>
                <p className="text-gray-500 text-sm">
                  {tSearch('noResultsHint', { phone: consultPhone })}
                </p>
                <a
                  href={formatTelHref(consultPhone)}
                  className="inline-flex items-center gap-2 mt-4 text-primary hover:underline font-medium"
                  aria-label={`${tSearch('noResultsHint', { phone: consultPhone })}`}
                >
                  <PhoneIcon className="w-4 h-4" />
                  {consultPhone}
                </a>
              </div>
            ) : (
              /* Results grid with Load More */
              <SearchResults
                key={JSON.stringify([locale, query])}
                initialPage={products}
                query={query}
                locale={locale}
              />
            )}
          </>
        ) : (
          /* No query - empty search state */
          <div className="bg-white rounded-xl shadow-sm p-12 text-center">
            <SearchIcon className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-700 font-medium mb-2">
              {tSearch('enterKeywords')}
            </p>
            <p className="text-gray-500 text-sm">{tSearch('hints')}</p>
          </div>
        )}
      </div>
    </>
  )
}
