import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { getTranslations } from 'next-intl/server'
import type { Metadata } from 'next'
import config from '@/payload.config'
import { parseQuoteId } from '@/lib/payload/quoteForm'
import { getPrimaryProductBrand } from '@/lib/payload/getPrimaryProductBrand'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { ProductCard } from '@/components/ui/ProductCard'
import { ProductGallery } from '@/components/product/ProductGallery'
import { SpecificationsTable } from '@/components/product/SpecificationsTable'
import { RichTextContent } from '@/components/product/RichTextContent'
import { QuoteRequestButton } from '@/components/ui/QuoteRequestButton'
import { MobileStickyBar } from '@/components/ui/MobileStickyBar'
import { JsonLd } from '@/components/seo/JsonLd'
import { getSiteUrl, productSchema, breadcrumbSchema } from '@/lib/seo/schema'
import { getHreflangAlternates } from '@/lib/seo/alternates'
import type { Brand, Product, Category } from '@/payload-types'
import type { Locale } from '@/i18n/config'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ locale: string; slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const payload = await getPayload({ config: await config })

  const { docs } = await payload.find({
    collection: 'products',
    overrideAccess: false,
    where: { slug: { equals: slug }, _status: { equals: 'published' } },
    limit: 1,
    locale: locale as Locale,
  })

  const product = docs[0]

  if (!product) {
    const tMeta = await getTranslations({ locale: locale as Locale, namespace: 'meta' })
    return {
      title: tMeta('productNotFound'),
    }
  }

  // SEO plugin meta (editor-overridable) takes precedence over generated values
  const meta = (product as { meta?: { title?: string | null; description?: string | null; image?: unknown } }).meta
  const metaImage = meta?.image && typeof meta.image === 'object'
    ? ((meta.image as { sizes?: { medium?: { url?: string } }; url?: string }).sizes?.medium?.url ?? (meta.image as { url?: string }).url)
    : null

  // Extract first image for og:image
  const firstImage = product.images?.[0]?.image
  const ogImageUrl =
    metaImage ??
    (typeof firstImage === 'object' && firstImage
      ? firstImage.sizes?.medium?.url ?? firstImage.url
      : null)

  const tMeta = await getTranslations({ locale: locale as Locale, namespace: 'meta' })
  const skuLabel = tMeta('skuLabel')

  const siteUrl = getSiteUrl()

  const title = meta?.title || product.name
  const description = meta?.description ||
    (product.sku
      ? `${product.name} - ${skuLabel}: ${product.sku} - VIES`
      : `${product.name} - VIES`)

  return {
    title,
    description,
    alternates: {
      canonical: `${siteUrl}/${locale}/product/${product.slug}`,
      languages: getHreflangAlternates(`/product/${product.slug}`).languages,
    },
    openGraph: {
      title,
      description,
      type: 'website',
      images: ogImageUrl ? [{ url: ogImageUrl }] : undefined,
    },
  }
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, slug } = await params
  const payload = await getPayload({ config: await config })
  const t = await getTranslations({ locale, namespace: 'products' })
  const tNav = await getTranslations({ locale, namespace: 'nav' })
  const tSpec = await getTranslations({ locale, namespace: 'spec' })

  // Fetch product by slug with relationships populated (Task 1.2)
  const { docs } = await payload.find({
    collection: 'products',
    overrideAccess: false,
    where: { slug: { equals: slug }, _status: { equals: 'published' } },
    limit: 1,
    locale: locale as Locale,
    depth: 2, // Populate brand and categories with their data
  })

  const product = docs[0]

  // Return 404 if product doesn't exist (Task 1.3)
  if (!product) {
    notFound()
  }

  const brands = (product.brand ?? [])
    .filter((brand): brand is Brand => typeof brand === 'object' && brand !== null)
    .map(({ id, name }) => ({ id, name }))
  const brand = getPrimaryProductBrand(product.brand)
  const quoteFormId =
    process.env.QUOTE_VALIDATION_ENABLED === '1'
      ? parseQuoteId(process.env.QUOTE_REQUEST_FORM_ID) ?? null
      : undefined

  // Extract categories data
  const categories = (product.categories ?? [])
    .map((cat) => (typeof cat === 'object' ? cat : null))
    .filter((cat): cat is Category => cat !== null)

  // Extract images for gallery
  const images = product.images ?? []

  // Extract specifications
  const specifications = product.specifications ?? []

  // Fetch related products (same category, exclude current) (AC #5)
  const categoryIds = product.categories?.map((cat) => typeof cat === 'object' ? cat.id : cat) ?? []

  let relatedProducts: Product[] = []
  if (categoryIds.length > 0) {
    const { docs: related } = await payload.find({
      collection: 'products',
      overrideAccess: false,
      where: {
        categories: { in: categoryIds },
        id: { not_equals: product.id },
        _status: { equals: 'published' },
      },
      limit: 4,
      sort: 'id',
      locale: locale as Locale,
      depth: 1,
    })
    relatedProducts = related
  }

  // Fetch site settings for mobile sticky bar contact info
  const siteSettings = await payload.findGlobal({
    slug: 'site-settings',
    locale: locale as Locale,
  })

  // Get contact info for mobile sticky bar
  const quotePhone = siteSettings.contact?.phone?.[0]?.number || '0903326309'
  const zaloUrl = siteSettings.social?.zalo || `https://zalo.me/${quotePhone}`

  // Structured data (Product + BreadcrumbList)
  const siteUrl = getSiteUrl()
  const firstImg = images[0]?.image
  const rawImage =
    typeof firstImg === 'object' && firstImg ? firstImg.sizes?.large?.url ?? firstImg.url : null
  const absImage = rawImage ? (rawImage.startsWith('http') ? rawImage : `${siteUrl}${rawImage}`) : null
  const productUrl = `${siteUrl}/${locale}/product/${product.slug}`
  const jsonLd = [
    productSchema({
      name: product.name,
      description: product.shortDescription || undefined,
      image: absImage,
      sku: product.sku,
      brand: product.brand?.length === 1 ? brand?.name : undefined,
      category: categories[0]?.name,
      url: productUrl,
    }),
    breadcrumbSchema([
      { name: 'VIES', url: `${siteUrl}/${locale}` },
      { name: tNav('breadcrumb.products'), url: `${siteUrl}/${locale}/products` },
      { name: product.name, url: productUrl },
    ]),
  ]

  return (
    <>
      <JsonLd data={jsonLd} />
      {/* Breadcrumb (Task 1.4): Home > Sản phẩm > [Product Name] */}
      <Breadcrumb
        items={[
          { label: tNav('breadcrumb.products'), href: `/${locale}/products` },
          { label: product.name },
        ]}
      />

      {/* Main Content */}
      <div className="bg-white">
        <div className="mx-auto max-w-[var(--container-max)] px-md py-lg md:py-xl">
          {/* Product Detail Grid - Gallery + Info (Task 1.6) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-lg lg:gap-xl">
            {/* Left: Product Gallery (Task 2) */}
            <ProductGallery images={images} productName={product.name} />

            {/* Right: Product Info (Task 3) */}
            <div className="min-w-0 space-y-md wrap-anywhere">
              <h1 className="text-3xl font-bold text-gray-900 md:text-4xl">
                {product.sku || product.name}
              </h1>
              {product.sku && <p className="text-text">{product.name}</p>}

              {/* Categories Links - Task 3.4 */}
              {categories.length > 0 && (
                <div className="flex items-center gap-sm flex-wrap">
                  <span className="text-gray-500">{t('category')}:</span>
                  {categories.map((cat, index) => (
                    <span key={cat.id}>
                      <Link
                        href={`/${locale}/products?category=${cat.slug}`}
                        className="text-gray-600 hover:text-primary hover:underline"
                      >
                        {cat.name}
                      </Link>
                      {index < categories.length - 1 && (
                        <span className="text-gray-400 ml-1">,</span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {quoteFormId === undefined && brand && (
                <p className="text-sm text-text-muted">
                  {t('brand')}:{' '}
                  <Link
                    href={`/${locale}/products?brand=${brand.slug}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {brand.name}
                  </Link>
                </p>
              )}

              <QuoteRequestButton
                key={product.id}
                productId={product.id}
                productName={product.name}
                productSku={product.sku ?? undefined}
                brands={brands}
                locale={locale}
                quoteFormId={quoteFormId}
              />
            </div>
          </div>

          {/* Product Description Section (Task 5) - AC #3 */}
          {product.description && (
            <section className="mt-xl border-t border-border pt-xl">
              <h2 className="text-xl font-semibold mb-md">{t('description')}</h2>
              <RichTextContent data={product.description} className="prose prose-gray max-w-none" />
            </section>
          )}

          {/* Specifications Table (Task 4) - AC #2 */}
          {specifications.length > 0 && (
            <SpecificationsTable
              specifications={specifications}
              title={t('specifications')}
              parameterLabel={tSpec('parameter')}
              valueLabel={tSpec('value')}
            />
          )}
        </div>
      </div>

      {/* Related Products Section (Task 6) - AC #5 */}
      {relatedProducts.length > 0 && (
        <section className="bg-gray-50 py-xl pb-24 md:pb-xl">
          <div className="mx-auto max-w-[var(--container-max)] px-md">
            <h2 className="text-2xl font-semibold mb-lg">{t('relatedProducts')}</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-md lg:gap-lg">
              {relatedProducts.map((relatedProduct) => (
                <ProductCard key={relatedProduct.id} product={relatedProduct} locale={locale} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Bottom padding when no related products to prevent content being obscured by mobile sticky bar */}
      {relatedProducts.length === 0 && <div className="pb-24 md:pb-0" />}

      {/* Mobile Sticky Bottom Bar - Only visible on mobile (< 768px) */}
      <MobileStickyBar phone={quotePhone} zaloUrl={zaloUrl} />
    </>
  )
}
