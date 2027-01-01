// @vitest-environment node

import { createElement } from 'react'
import { NextRequest } from 'next/server'
import { revalidateTag } from 'next/cache'
import type { SearchPageData } from '@/lib/payload/searchProducts'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getPayload, type Payload } from 'payload'
import { updateQuoteForm } from '@/lib/payload/updateQuoteForm'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type { FormSubmission, Product } from '@/payload-types'
import { startDisposablePostgres } from '../helpers/disposablePostgres'

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: { count?: number }) =>
    values?.count === undefined ? key : String(values.count),
}))
vi.mock('@/components/ui/Breadcrumb', () => ({ Breadcrumb: () => null }))
vi.mock('@/components/ui/SearchBar', () => ({ SearchBar: () => null }))
vi.mock('@/components/ui/BrandLogoBar', () => ({ BrandLogoBar: () => null }))
vi.mock('@/components/ui/QuoteRequestButton', () => ({
  QuoteRequestButton: ({ quoteFormId }: { quoteFormId: number }) =>
    createElement('div', { 'data-quote-form': quoteFormId }),
}))
vi.mock('@/components/ui/MobileStickyBar', () => ({ MobileStickyBar: () => null }))
vi.mock('@/components/product/ProductGallery', () => ({ ProductGallery: () => null }))
vi.mock('@/i18n/navigation', async () => ({ Link: (await import('next/link')).default }))
vi.mock('@/components/search/SearchResults', () => ({
  SearchResults: ({ initialPage }: { initialPage: SearchPageData }) =>
    createElement('div', {
      'data-search-page': initialPage.nextPage,
      'data-search-ids': initialPage.results.map(({ id }) => id).join(','),
      'data-search-total': initialPage.totalDocs,
    }),
}))
vi.mock('next/cache', () => ({
  unstable_cache: (load: unknown) => load,
  revalidateTag: vi.fn(),
}))
vi.mock('@/app/(frontend)/[locale]/products/ProductsPageClient', () => ({
  ProductsPageClient: ({
    products,
    totalProducts,
  }: {
    products: Product[]
    totalProducts: number
  }) =>
    createElement(
      'div',
      { 'data-total': totalProducts },
      JSON.stringify(products.map(({ id }) => id)),
    ),
}))

const message = {
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        version: 1,
        children: [{ type: 'text', text: 'Thank you', version: 1 }],
      },
    ],
    direction: null,
    format: '' as const,
    indent: 0,
    version: 1,
  },
}
const quoteFixture = {
  name: 'Customer',
  phone: '0900000000',
  productName: 'Client supplied name',
  productSku: 'Client supplied SKU',
  brandName: 'Client supplied brand',
}

// Run with VIES_TEST_PHASE_3_PG=1. The suite always provisions its own database.
describe.skipIf(process.env.VIES_TEST_PHASE_3_PG !== '1')(
  'Phase 3 catalog and quote on PostgreSQL',
  () => {
    let db: Awaited<ReturnType<typeof startDisposablePostgres>> | undefined
    let payload: Payload | undefined
    let productsPage: typeof import('@/app/(frontend)/[locale]/products/page').default
    let post: typeof import('@/app/(payload)/api/[...slug]/route').POST
    let graphql: typeof import('@/app/(payload)/api/graphql/route').POST
    let branded: Product
    let unbranded: Product
    let draft: Product
    let selected: number
    let unrelated: number
    let contactFormId: number
    let quoteFormId: number
    const sendEmail = vi.fn(async (_email: Parameters<Payload['sendEmail']>[0]) => ({}))

    beforeAll(async () => {
      db = await startDisposablePostgres()
      const connectionString = `postgresql://${db.user}:${db.password}@${db.host}:${db.port}/postgres`
      vi.stubEnv('DATABASE_URL', connectionString)
      vi.stubEnv('VIES_PRODUCT_MERGE_MANIFEST', undefined)
      vi.stubEnv('PAYLOAD_SECRET', 'phase-3-isolated-test-secret')
      vi.stubEnv('QUOTE_REQUEST_FORM_ID', undefined)
      vi.stubEnv('QUOTE_VALIDATION_ENABLED', undefined)

      const { default: config } = await import('@/payload.config')
      const sanitized = await config
      const init = sanitized.db.init
      sanitized.db.init = (args) => {
        const adapter = init(args) as PostgresAdapter
        // Push only to the disposable database. The migration suite uses its own database.
        adapter.poolOptions = { connectionString }
        adapter.disableCreateDatabase = true
        adapter.prodMigrations = undefined
        adapter.push = true
        return adapter
      }
      payload = await getPayload({ config: sanitized })
      vi.spyOn(payload, 'sendEmail').mockImplementation(sendEmail)

      const contact = await payload.create({
        collection: 'forms',
        data: {
          title: 'Contact Form',
          confirmationMessage: message,
          fields: [{ blockType: 'text', name: 'name', label: 'Name' }],
        },
      })
      contactFormId = contact.id

      const quote = await payload.create({
        collection: 'forms',
        data: {
          title: 'Quote Request',
          confirmationMessage: message,
          fields: Object.keys({ name: '', phone: '', productName: '', productSku: '' }).map(
            (name) => ({
              blockType: 'text',
              name,
              label: name,
            }),
          ),
          emails: [
            {
              emailTo: 'quotes@example.invalid',
              subject: 'Quote request ({{brandName}})',
              message,
            },
          ],
        },
      })
      quoteFormId = quote.id

      const first = await payload.create({
        collection: 'brands',
        data: { name: 'FAG', slug: 'fag' },
      })
      const second = await payload.create({
        collection: 'brands',
        data: { name: 'SKF', slug: 'skf' },
      })
      const other = await payload.create({
        collection: 'brands',
        data: { name: 'NTN', slug: 'ntn' },
      })
      selected = second.id
      unrelated = other.id
      const bearings = await payload.create({
        collection: 'categories',
        data: { name: 'Bearings', slug: 'bearings' },
      })
      const spares = await payload.create({
        collection: 'categories',
        data: { name: 'Spares', slug: 'spares' },
      })
      const brands = [first.id, second.id]
      branded = await payload.create({
        collection: 'products',
        data: {
          name: 'Bearing',
          slug: 'bearing-6205',
          sku: '6205',
          brand: brands,
          categories: [bearings.id, spares.id],
          _status: 'published',
        },
      })
      await payload.update({
        collection: 'products',
        id: branded.id,
        locale: 'en',
        data: { name: 'English bearing' },
      })
      unbranded = await payload.create({
        collection: 'products',
        data: { name: 'Unbranded', slug: 'unbranded', sku: 'U-1', _status: 'published' },
      })
      draft = await payload.create({
        collection: 'products',
        draft: true,
        data: {
          name: 'Draft bearing',
          slug: 'draft-bearing',
          sku: 'D-1',
          featured: true,
          brand: brands,
          categories: [bearings.id],
          _status: 'draft',
        },
      })

      ;({ default: productsPage } = await import('@/app/(frontend)/[locale]/products/page'))
      ;({ POST: post } = await import('@/app/(payload)/api/[...slug]/route'))
      ;({ POST: graphql } = await import('@/app/(payload)/api/graphql/route'))
    }, 60_000)

    afterAll(async () => {
      try {
        if (payload) {
          await payload.destroy()
          await (payload.db as Pick<PostgresAdapter, 'pool'>).pool.end()
        }
      } finally {
        vi.unstubAllEnvs()
        await db?.stop()
      }
    }, 20_000)

    async function submit(
      form: number | string,
      fields: Record<string, string>,
      extra: NonNullable<FormSubmission['submissionData']> = [],
    ) {
      return post(
        new Request('http://localhost/api/form-submissions?locale=vi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            form,
            submissionData: [
              ...Object.entries(fields).map(([field, value]) => ({ field, value })),
              ...extra,
            ],
          }),
        }),
        { params: Promise.resolve({ slug: ['form-submissions'] }) },
      )
    }

    async function savedFields(id: number) {
      const doc = await payload!.findByID({ collection: 'form-submissions', id, depth: 0 })
      return Object.fromEntries(
        (doc.submissionData ?? []).map(({ field, value }) => [field, value]),
      )
    }

    function submissionCount() {
      return payload!.count({
        collection: 'form-submissions',
        where: { form: { equals: quoteFormId } },
      })
    }

    it.each(['fag', 'skf', 'fag,skf'])(
      'returns one published product and count one for %s',
      async (brand) => {
        const page = await productsPage({
          params: Promise.resolve({ locale: 'vi' }),
          searchParams: Promise.resolve({ brand, category: 'bearings,spares' }),
        })
        expect(renderToStaticMarkup(page)).toContain(`data-total="1">[${branded.id}]</div>`)
      },
    )

    it('renders one card per published ID in brand, category, featured and related sections', async () => {
      const [{ default: home }, { default: brand }, { default: category }, { default: detail }] =
        await Promise.all([
          import('@/app/(frontend)/[locale]/page'),
          import('@/app/(frontend)/[locale]/brands/[slug]/page'),
          import('@/app/(frontend)/[locale]/categories/[slug]/page'),
          import('@/app/(frontend)/[locale]/product/[slug]/page'),
        ])
      const related = await payload!.create({
        collection: 'products',
        data: {
          name: 'Related unbranded bearing',
          slug: 'related-unbranded-bearing',
          categories: branded.categories!.map((cat) => typeof cat === 'object' ? cat.id : cat),
          featured: true,
          _status: 'published',
        },
      })

      for (const locale of ['vi', 'en']) {
        const props = (slug: string) => ({
          params: Promise.resolve({ locale, slug }),
          searchParams: Promise.resolve({}),
        })
        const href = (slug: string) => `href="/${locale}/product/${slug}"`
        const countLinks = (html: string, slug: string) => html.split(href(slug)).length - 1

        const brandHtml = renderToStaticMarkup(await brand(props('skf')))
        expect(countLinks(brandHtml, branded.slug)).toBe(1)
        expect(countLinks(brandHtml, related.slug)).toBe(0)
        expect(countLinks(brandHtml, draft.slug)).toBe(0)

        const categoryHtml = renderToStaticMarkup(await category(props('bearings')))
        expect(countLinks(categoryHtml, branded.slug)).toBe(1)
        expect(countLinks(categoryHtml, related.slug)).toBe(1)
        expect(countLinks(categoryHtml, draft.slug)).toBe(0)

        const detailHtml = renderToStaticMarkup(await detail(props(branded.slug)))
        expect(countLinks(detailHtml, related.slug)).toBe(1)
        expect(countLinks(detailHtml, branded.slug)).toBe(0)
        expect(countLinks(detailHtml, draft.slug)).toBe(0)

        const homeHtml = renderToStaticMarkup(await home(props('')))
        expect(countLinks(homeHtml, related.slug)).toBe(1)
        expect(countLinks(homeHtml, draft.slug)).toBe(0)
      }

      vi.mocked(revalidateTag).mockClear()
      await payload!.update({
        collection: 'products',
        id: related.id,
        data: { _status: 'draft' },
      })
      expect(revalidateTag).toHaveBeenCalledWith('home-data', { expire: 0 })
      expect(revalidateTag).toHaveBeenCalledWith('product-filters', { expire: 0 })
      for (const locale of ['vi', 'en']) {
        const homeHtml = renderToStaticMarkup(await home({ params: Promise.resolve({ locale }) }))
        expect(homeHtml).not.toContain(`href="/${locale}/product/${related.slug}"`)
      }
    })

    it('keeps localized search, suggestions and consecutive pages in the same order', async () => {
      const [{ default: searchPage }, { GET: getPage }, { GET: suggest }] = await Promise.all([
        import('@/app/(frontend)/[locale]/search/page'),
        import('@/app/(frontend)/api/search-page/route'),
        import('@/app/(frontend)/api/search/route'),
      ])
      const ids: number[] = []
      for (let index = 0; index < 14; index++) {
        const product = await payload!.create({
          collection: 'products',
          locale: 'vi',
          data: {
            name: 'Bạc đạn giống nhau',
            slug: `search-bearing-${index}`,
            sku: index === 0 ? 'search-sku' : '',
            brand: [selected, unrelated],
            _status: 'published',
          },
        })
        await payload!.update({
          collection: 'products',
          id: product.id,
          locale: 'en',
          data: { name: 'Identical bearing' },
        })
        ids.push(product.id)
      }
      await payload!.create({
        collection: 'products',
        locale: 'en',
        draft: true,
        data: { name: 'Identical bearing', slug: 'search-draft', brand: [selected, unrelated], _status: 'draft' },
      })

      const q = '  Identical SKF bearing NTN  '
      const locale = 'en'
      function request(path: string, params: Record<string, string>) {
        return new NextRequest(`http://localhost/api/${path}?${new URLSearchParams(params)}`)
      }

      const initial = renderToStaticMarkup(
        await searchPage({
          params: Promise.resolve({ locale }),
          searchParams: Promise.resolve({ q }),
        }),
      )
      expect(initial).toContain('data-search-page="2"')
      expect(initial).toContain('data-search-total="14"')
      expect(initial).toContain(`data-search-ids="${ids.slice(0, 12).join(',')}"`)

      const paged: SearchPageData = await (
        await getPage(request('search-page', { q, locale, page: '2' }))
      ).json()
      expect(paged.results.map(({ id }) => id)).toEqual(ids.slice(12))
      expect(paged.results.map(({ sku }) => sku)).toEqual([null, null])
      expect(paged).toMatchObject({ totalDocs: 14, hasNextPage: false, nextPage: null })

      const response = await suggest(request('search', { q, locale }))
      expect(response.status).toBe(200)
      const suggestions: { results: Pick<Product, 'id'>[] } = await response.json()
      expect(suggestions.results.map(({ id }) => id)).toEqual(ids.slice(0, 6))

      const vietnamese: SearchPageData = await (
        await getPage(request('search-page', { q: 'Bạc đạn giống nhau', locale: 'vi' }))
      ).json()
      expect(vietnamese.results.map(({ id }) => id)).toEqual(ids.slice(0, 12))
      const sku: SearchPageData = await (
        await getPage(request('search-page', { q: 'search-sku', locale: 'en' }))
      ).json()
      expect(sku.results.map(({ id }) => id)).toEqual(ids.slice(0, 1))
    }, 20_000)

    it('matches every search token against localized name, SKU or any exact brand', async () => {
      const [{ GET: getPage }, { GET: suggest }] = await Promise.all([
        import('@/app/(frontend)/api/search-page/route'),
        import('@/app/(frontend)/api/search/route'),
      ])
      const partner = await payload!.create({
        collection: 'brands',
        locale: 'vi',
        data: { name: 'ĐốiTác', slug: 'timken-industrial' },
      })
      const demo = await payload!.create({
        collection: 'products',
        locale: 'vi',
        data: {
          name: 'Bạc đạn đa hãng',
          slug: 'search-demo-tokens',
          sku: 'DEMO-BRAND-6205',
          brand: [...(branded.brand ?? []).map((brand) => typeof brand === 'object' ? brand.id : brand), unrelated, partner.id],
          _status: 'published',
        },
      })
      await payload!.update({
        collection: 'products',
        id: demo.id,
        locale: 'en',
        data: { name: 'Multipartner bearing' },
      })
      const named = await payload!.create({
        collection: 'products',
        locale: 'vi',
        data: { name: 'SKF mẫu thử dự phòng', slug: 'search-name-or', _status: 'published' },
      })
      await payload!.create({
        collection: 'products',
        locale: 'vi',
        draft: true,
        data: { name: 'Multipartner bearing', slug: 'search-tokens-draft', sku: '6205-DRAFT', brand: [unrelated], _status: 'draft' },
      })
      const request = (q: string, locale = 'en') =>
        new NextRequest(`http://localhost/api/search-page?${new URLSearchParams({ q, locale, limit: '50' })}`)
      async function ids(q: string, locale?: string) {
        const response = await getPage(request(q, locale))
        expect(response.status).toBe(200)
        const page: SearchPageData = await response.json()
        const matches = page.results.map(({ id }) => id)
        expect(page.totalDocs).toBe(matches.length)
        return matches
      }

      expect(await ids('6205 SKF')).toEqual(expect.arrayContaining([demo.id, branded.id]))
      for (const q of ['6205 NTN', 'NTN 6205', '  6205   ntn  ', '6205 SKF NTN', 'Multipartner 6205 SKF', '6205 timken-industrial', '6205 ĐỐITÁC']) {
        expect(await ids(q), q).toEqual([demo.id])
      }
      expect(await ids('6205 NTN', 'vi')).toEqual([demo.id])
      expect(await ids('SKF', 'vi')).toEqual(expect.arrayContaining([demo.id, branded.id, named.id]))
      expect(await ids('dự phòng', 'vi')).toEqual([named.id])
      for (const q of ['6205 SKF XYZ', '6205 NT', '6205-2RS', 'Timken Industrial', '6205%', '620_']) {
        expect(await ids(q), q).toEqual([])
      }

      const quick = await suggest(request('  NTN   6205   '))
      expect(await quick.json()).toMatchObject({ results: [{ id: demo.id }] })
    })

    it('emits the canonical published product in both locales in metadata and sitemap', async () => {
      const [{ generateMetadata }, { default: sitemap }] = await Promise.all([
        import('@/app/(frontend)/[locale]/product/[slug]/page'),
        import('@/app/(frontend)/sitemap'),
      ])
      const routes = await sitemap()
      expect(routes.filter(({ url }) => url.endsWith(`/product/${draft.slug}`))).toHaveLength(0)
      const canonical = routes.filter(({ url }) => url.endsWith(`/product/${branded.slug}`))
      expect(canonical).toHaveLength(2)
      for (const locale of ['vi', 'en']) {
        const metadata = await generateMetadata({
          params: Promise.resolve({ locale, slug: branded.slug }),
        })
        const route = canonical.find(({ url }) =>
          url.endsWith(`/${locale}/product/${branded.slug}`),
        )
        expect(metadata.title).toBe(locale === 'vi' ? branded.name : 'English bearing')
        expect(metadata.alternates?.canonical).toEqual(route?.url)
        expect(metadata.alternates?.languages).toEqual(route?.alternates?.languages)
      }
    })

    it('finds the current quote form by title on both product locales without either environment variable', async () => {
      const { default: detail } = await import('@/app/(frontend)/[locale]/product/[slug]/page')
      for (const locale of ['vi', 'en']) {
        const html = renderToStaticMarkup(
          await detail({ params: Promise.resolve({ locale, slug: branded.slug }) }),
        )
        expect(html).toContain(`data-quote-form="${quoteFormId}"`)
      }
    })

    it('persists the selected second brand and server-derived snapshots through REST without either environment variable', async () => {
      sendEmail.mockClear()
      const response = await submit(quoteFormId, {
        ...quoteFixture,
        productId: String(branded.id),
        brandId: String(selected),
      })
      expect(response.status).toBe(201)
      const { doc } = await response.json()
      expect(await savedFields(doc.id)).toMatchObject({
        productId: String(branded.id),
        brandId: String(selected),
        productName: 'Bearing',
        productSku: '6205',
        brandName: 'SKF',
      })
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ subject: 'Quote request (SKF)' }),
      )
    })

    it.each([undefined, ''])(
      'accepts unbranded products and renders the email with a blank brand for %s',
      async (brandId) => {
        sendEmail.mockClear()
        const response = await submit(quoteFormId, {
          ...quoteFixture,
          productId: String(unbranded.id),
          ...(brandId === undefined ? {} : { brandId }),
        })
        expect(response.status).toBe(201)
        const { doc } = await response.json()
        const snapshot = await savedFields(doc.id)
        expect(snapshot).toMatchObject({
          productId: String(unbranded.id),
          productSku: 'U-1',
          brandName: '',
        })
        expect(snapshot.brandId).toBeUndefined()
        expect(sendEmail).toHaveBeenCalledWith(
          expect.objectContaining({ subject: 'Quote request ()' }),
        )
      },
    )

    it.each([
      ['missing brand on a branded product', () => ({ productId: String(branded.id) })],
      [
        'brand outside the product membership',
        () => ({ productId: String(branded.id), brandId: String(unrelated) }),
      ],
      [
        'brand on an unbranded product',
        () => ({ productId: String(unbranded.id), brandId: String(selected) }),
      ],
      ['draft product', () => ({ productId: String(draft.id), brandId: String(selected) })],
      ['unknown product', () => ({ productId: '2147483647', brandId: String(selected) })],
      ['missing product', () => ({ brandId: String(selected) })],
    ])('rejects %s before storing a submission or emailing', async (_case, fields) => {
      const before = await submissionCount()
      sendEmail.mockClear()
      const response = await submit(quoteFormId, { ...quoteFixture, ...fields() })
      const after = await submissionCount()
      const data = await response.json()

      expect.soft(response.status).toBeGreaterThanOrEqual(400)
      expect.soft(response.status).toBeLessThan(500)
      expect.soft(data.errors?.[0]?.message ?? data.message).toEqual(expect.any(String))
      expect.soft(after.totalDocs).toBe(before.totalDocs)
      expect.soft(sendEmail).not.toHaveBeenCalled()
    })

    it('rejects duplicate IDs and keeps the quote and email counts unchanged', async () => {
      const before = await submissionCount()
      sendEmail.mockClear()
      const response = await submit(
        quoteFormId,
        { ...quoteFixture, productId: String(branded.id), brandId: String(selected) },
        [{ field: 'brandId', value: String(unrelated) }],
      )
      expect(response.status).toBe(400)
      expect(await submissionCount()).toEqual(before)
      expect(sendEmail).not.toHaveBeenCalled()
    })

    it('uses the GraphQL locale and the same validation and snapshot rules', async () => {
      async function submitGraphql(brandId: string) {
        const fields = { ...quoteFixture, productId: String(branded.id), brandId }
        return graphql(
          new Request('http://localhost/api/graphql', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query:
                'mutation Quote($data: mutationFormSubmissionInput!) { createFormSubmission(data: $data, locale: en) { id } }',
              variables: {
                data: {
                  form: quoteFormId,
                  submissionData: Object.entries(fields).map(([field, value]) => ({
                    field,
                    value,
                  })),
                },
              },
            }),
          }),
        )
      }

      const valid = await (await submitGraphql(String(selected))).json()
      expect(valid.errors).toBeUndefined()
      expect(await savedFields(valid.data.createFormSubmission.id)).toMatchObject({
        productName: 'English bearing',
        productSku: '6205',
        brandName: 'SKF',
      })
      const count = await submissionCount()
      sendEmail.mockClear()
      const invalid = await (await submitGraphql(String(unrelated))).json()
      expect(invalid.errors?.[0]?.message).toMatch(/brand/i)
      expect(await submissionCount()).toEqual(count)
      expect(sendEmail).not.toHaveBeenCalled()
    })

    it('upgrades the existing quote form once and preserves its email template', async () => {
      const original = await payload!.findByID({ collection: 'forms', id: quoteFormId })
      expect((await updateQuoteForm(payload!, quoteFormId, false)).missing).toEqual([
        'productId',
        'brandId',
        'brandName',
      ])
      await updateQuoteForm(payload!, quoteFormId, true)
      expect((await updateQuoteForm(payload!, quoteFormId, true)).missing).toEqual([])
      const updated = await payload!.findByID({ collection: 'forms', id: quoteFormId })
      expect(updated.fields?.slice(0, original.fields?.length)).toEqual(original.fields)
      expect(updated.emails).toEqual(original.emails)
    })

    it.each([
      { label: 'null SKU and no brand', slug: 'null-sku', sku: null },
      { label: 'null SKU and selected brand', slug: 'null-sku-branded', sku: null, branded: true },
      {
        label: 'legacy whitespace SKU and selected brand',
        slug: 'legacy-blank-sku',
        sku: ' \t ',
        branded: true,
      },
    ])('stores a quote without the SKU row for $label', async ({ slug, sku, branded }) => {
      const product = await payload!.create({
        collection: 'products',
        data: {
          name: 'Product without SKU',
          slug,
          _status: 'published',
          brand: branded ? [selected] : [],
        },
      })
      if (sku !== null) {
        const { pool } = payload!.db as Pick<PostgresAdapter, 'pool'>
        await pool.query('UPDATE products SET sku = $1 WHERE id = $2', [sku, product.id])
      }
      await updateQuoteForm(payload!, quoteFormId, true)
      sendEmail.mockClear()

      const response = await submit(quoteFormId, {
        ...(branded ? quoteFixture : { name: quoteFixture.name }),
        productId: String(product.id),
        ...(branded ? { brandId: String(selected) } : {}),
      })
      const body = await response.json()
      expect(response.status, JSON.stringify(body.errors ?? [])).toBe(201)
      const snapshot = await savedFields(body.doc.id)
      expect(snapshot).toMatchObject({
        productId: String(product.id),
        productName: 'Product without SKU',
        brandName: branded ? 'SKF' : '',
      })
      expect(snapshot.brandId).toBe(branded ? String(selected) : undefined)
      expect(snapshot).not.toHaveProperty('productSku')
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ subject: branded ? 'Quote request (SKF)' : 'Quote request ()' }),
      )
    })

    it.each(['duplicate', 'renamed'] as const)(
      'fails closed with a %s quote form',
      async (state) => {
        const duplicate =
          state === 'duplicate'
            ? await payload!.create({
                collection: 'forms',
                data: { title: 'Quote Request', confirmationMessage: message },
              })
            : undefined
        if (!duplicate) {
          await payload!.update({
            collection: 'forms',
            id: quoteFormId,
            data: { title: 'Renamed Quote Request' },
          })
        }
        try {
          const { default: detail } = await import('@/app/(frontend)/[locale]/product/[slug]/page')
          const html = renderToStaticMarkup(
            await detail({ params: Promise.resolve({ locale: 'vi', slug: branded.slug }) }),
          )
          expect(html).toContain('quoteRequest.unavailable')
          expect(html).not.toContain('data-quote-form')

          const before = await submissionCount()
          sendEmail.mockClear()
          const response = await submit(quoteFormId, {
            ...quoteFixture,
            productId: String(branded.id),
            brandId: String(selected),
          })
          expect(response.status).toBe(400)
          const { errors } = await response.json()
          expect(errors[0].message).toMatch(/form is unavailable/i)
          expect(await submissionCount()).toEqual(before)
          expect(sendEmail).not.toHaveBeenCalled()
        } finally {
          if (duplicate) await payload!.delete({ collection: 'forms', id: duplicate.id })
          else
            await payload!.update({
              collection: 'forms',
              id: quoteFormId,
              data: { title: 'Quote Request' },
            })
        }
      },
    )

    it('rejects old quotes without productId and rejects sending a quote to Contact', async () => {
      const before = await submissionCount()
      sendEmail.mockClear()
      expect((await submit(quoteFormId, { name: quoteFixture.name })).status).toBe(400)
      expect(
        (
          await submit(contactFormId, {
            ...quoteFixture,
            productId: String(branded.id),
            brandId: String(selected),
          })
        ).status,
      ).toBe(400)
      expect(await submissionCount()).toEqual(before)
      expect(sendEmail).not.toHaveBeenCalled()
    })

    it('rejects a noncanonical form ID before Payload coerces it', async () => {
      const before = await submissionCount()
      sendEmail.mockClear()
      const response = await submit(`0${quoteFormId}`, { name: quoteFixture.name })
      expect(response.status).toBe(400)
      expect(await submissionCount()).toEqual(before)
      expect(sendEmail).not.toHaveBeenCalled()
    })

    it.each(['remove membership', 'unpublish', 'delete'] as const)(
      'rejects the stale request when a concurrent writer commits: %s',
      async (change) => {
        const product = await payload!.create({
          collection: 'products',
          data: {
            name: 'Concurrent quote fixture',
            slug: `race-${change}`,
            _status: 'published',
            brand: [selected],
          },
        })
        const before = await submissionCount()
        sendEmail.mockClear()
        const pool = (payload!.db as Pick<PostgresAdapter, 'pool'>).pool
        const writer = await pool.connect()
        let pending: ReturnType<typeof submit> | undefined
        try {
          await writer.query('BEGIN')
          const {
            rows: [{ pg_backend_pid: pid }],
          } = await writer.query<{ pg_backend_pid: number }>('SELECT pg_backend_pid()')
          if (change === 'remove membership') {
            await writer.query('DELETE FROM products_rels WHERE parent_id = $1 AND path = $2', [
              product.id,
              'brand',
            ])
          } else if (change === 'unpublish') {
            await writer.query("UPDATE products SET _status = 'draft' WHERE id = $1", [product.id])
          } else {
            await writer.query('DELETE FROM products WHERE id = $1', [product.id])
          }
          pending = submit(quoteFormId, {
            ...quoteFixture,
            productId: String(product.id),
            brandId: String(selected),
          })
          await vi.waitFor(
            async () => {
              const {
                rows: [{ blocked }],
              } = await pool.query<{ blocked: boolean }>(
                'SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))) AS blocked',
                [pid],
              )
              expect(blocked).toBe(true)
            },
            { timeout: 2000 },
          )
          await writer.query('COMMIT')

          const response = await pending
          expect(response.status).toBe(400)
          expect(await submissionCount()).toEqual(before)
          expect(sendEmail).not.toHaveBeenCalled()
        } finally {
          try {
            await writer.query('ROLLBACK')
          } finally {
            writer.release()
            await pending
          }
        }
      },
    )

    it('keeps Contact submission working without quote identifiers', async () => {
      const fields = { name: 'Contact customer' }
      const response = await submit(contactFormId, fields)
      expect(response.status).toBe(201)
      const { doc } = await response.json()
      expect(await savedFields(doc.id)).toEqual(fields)
    })
  },
)
