import { NextResponse, type NextRequest } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { defaultLocale, locales } from './i18n/config'
import { readProductMergeManifest } from './lib/payload/productMergeManifest'

const handleLocale = createMiddleware({
  locales,
  defaultLocale,
  localePrefix: 'as-needed',
})

export default async function proxy(request: NextRequest) {
  const match = request.nextUrl.pathname.match(/^(?:\/([^/]+))?\/product\/([^/]+)\/?$/)
  if (!match) return handleLocale(request)

  const [, locale = defaultLocale, slug] = match
  if (!locales.some((supported) => supported === locale)) return handleLocale(request)

  const [{ getPayload }, { default: payloadConfig }] = await Promise.all([
    import('payload'),
    import('./payload.config'),
  ])
  const payload = await getPayload({ config: payloadConfig })
  const manifest = await readProductMergeManifest()
  if (!manifest) return handleLocale(request)
  const alias = manifest.aliases.find((entry) => entry.slug === slug)
  if (!alias) return handleLocale(request)

  const product = await payload.findByID({
    collection: 'products',
    id: alias.productId,
    select: { slug: true },
    depth: 0,
    disableErrors: true,
    overrideAccess: false,
  })
  if (!product?.slug || manifest.aliases.some((entry) => entry.slug === product.slug)) {
    return new NextResponse(null, { status: 404 })
  }

  const url = request.nextUrl.clone()
  const prefix = locale === defaultLocale ? '' : `/${locale}`
  url.pathname = `${prefix}/product/${encodeURIComponent(product.slug)}`
  return NextResponse.redirect(url, 308)
}

export const config = {
  matcher: [
    // Match all pathnames except for
    // - /api (API routes)
    // - /admin (Payload admin)
    // - /_next (Next.js internals)
    // - /static (static files)
    // - .*\\..* (files with extensions)
    '/((?!api|admin|_next|static|.*\\..*).*)',
  ],
}
