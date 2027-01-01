import { expect, test, type APIRequestContext, type Locator, type Request } from '@playwright/test'

// In Payload Admin on a seeded isolated instance, publish:
// - phase4-many: "Ổ bi rãnh sâu", SKU 6205, brands NRF then SKF, two distinct media images, shared category with phase4-one
// - phase4-one: one brand, SKF
// - phase4-none: empty brands and SKU, name available in Vietnamese and English
// Run with VIES_PHASE4_TEST_ORIGIN=http://localhost:<isolated-port> pnpm exec playwright test -c tests/phase4/playwright.config.ts
// Chromium intercepts quote requests. Form, product and brand IDs are read from the fixture instance.
const submissions = /\/api\/form-submissions\/?(?:\?.*)?$/
const staleBrandError = 'Thương hiệu đã chọn không còn thuộc sản phẩm.'
const contact = {
  name: 'Nguyễn Văn An',
  phone: '0901234567',
  email: 'an@example.com',
  quantity: '12',
  note: 'Giao trong tuần này',
}

async function readId(request: APIRequestContext, collection: 'products' | 'brands', slug: string) {
  const response = await request.get('/api/' + collection, {
    params: { 'where[slug][equals]': slug, depth: 0, limit: 1 },
  })
  expect(response.ok()).toBe(true)
  const { docs } = await response.json()
  expect(docs, `Published fixture ${collection}/${slug}`).toHaveLength(1)
  expect(docs[0].id).toEqual(expect.any(Number))
  return String(docs[0].id)
}

async function readQuoteFormId(request: APIRequestContext) {
  const response = await request.get('/api/forms', {
    params: { 'where[title][equals]': 'Quote Request', depth: 0, limit: 2 },
  })
  expect(response.ok()).toBe(true)
  const { docs } = await response.json()
  expect(docs).toHaveLength(1)
  return docs[0].id
}

function submittedFields(request: Request, formId: number) {
  expect(request.method()).toBe('POST')
  const { form, submissionData } = request.postDataJSON()
  expect(form).toBe(formId)
  return Object.fromEntries(
    (submissionData as { field: string; value: string | null }[]).map(({ field, value }) => [
      field,
      value,
    ]),
  )
}

async function fillContact(dialog: Locator) {
  for (const [name, value] of Object.entries(contact)) {
    await dialog.locator(`[name="${name}"]`).fill(value)
  }
  await dialog.getByRole('checkbox').check()
}

test.skip(
  !process.env.VIES_PHASE4_TEST_ORIGIN,
  'Set VIES_PHASE4_TEST_ORIGIN to a running isolated instance with the Phase 4 fixtures',
)

test.beforeEach(async ({ context }) => {
  await context.route(/\/api\/forms\?/, (route) => route.abort())
  await context.route(submissions, (route) => route.abort())
})

test('defaults to NRF, keeps the gallery and URL, and retains a failed SKF quote across reopen', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/product/phase4-many')

  const options = page.getByRole('group', { name: 'Chọn thương hiệu (2)' })
  const nrf = options.getByRole('radio', { name: 'NRF', exact: true })
  const skf = options.getByRole('radio', { name: 'SKF', exact: true })
  await expect(options.getByRole('radio')).toHaveCount(2)
  await expect(nrf).toBeChecked()
  await expect(skf).not.toBeChecked()

  const gallery = page.getByRole('region', { name: 'Thư viện hình ảnh sản phẩm' })
  const secondThumbnail = gallery.getByRole('tab', { name: 'Xem hình 2 trong số 2' })
  const selectedImage = gallery.locator('#main-product-image img')
  const imageSrc = () => selectedImage.evaluate((img: HTMLImageElement) => img.src)
  const firstSrc = await imageSrc()
  await gallery.press('ArrowRight')
  await expect(secondThumbnail).toHaveAttribute('aria-selected', 'true')
  await expect.poll(imageSrc).not.toBe(firstSrc)
  const secondSrc = await imageSrc()
  const url = page.url()
  const canonical = page.locator('link[rel="canonical"]')
  const canonicalHref = () => canonical.evaluate((link: HTMLLinkElement) => link.href)
  const canonicalUrl = await canonicalHref()

  await nrf.press('ArrowRight')
  await expect(skf).toBeChecked()
  await expect(skf).toBeFocused()
  await expect(nrf).not.toBeChecked()
  await expect(secondThumbnail).toHaveAttribute('aria-selected', 'true')
  await expect.poll(imageSrc).toBe(secondSrc)
  await expect(page).toHaveURL(url)
  await expect.poll(canonicalHref).toBe(canonicalUrl)

  const productId = await readId(request, 'products', 'phase4-many')
  const brandId = await readId(request, 'brands', 'skf')
  const formId = await readQuoteFormId(request)
  let attempts = 0
  await page.route(submissions, (route) => {
    attempts += 1
    return route.fulfill({ status: 400, json: { errors: [{ message: staleBrandError }] } })
  })
  const open = page.getByRole('button', { name: 'Yêu cầu báo giá', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Yêu cầu báo giá' })
  await open.click()
  await expect(dialog).toContainText('SKF')
  const close = dialog.getByRole('button', { name: 'Đóng', exact: true })
  const send = dialog.getByRole('button', { name: 'Gửi yêu cầu báo giá' })
  await expect(close).toBeFocused()
  await close.press('Shift+Tab')
  await expect(send).toBeFocused()
  await send.press('Tab')
  await expect(close).toBeFocused()

  await dialog.getByLabel('Số điện thoại').fill('123')
  await dialog.getByLabel('Số điện thoại').press('Enter')
  await expect(dialog.getByLabel('Số điện thoại')).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true')
  expect(attempts).toBe(0)
  await fillContact(dialog)

  const [response] = await Promise.all([page.waitForResponse(submissions), send.click()])
  expect(submittedFields(response.request(), formId)).toMatchObject({
    ...contact,
    productId,
    brandId,
  })
  await expect(dialog.getByRole('alert')).toContainText(staleBrandError)
  await expect(send).toBeEnabled()
  await expect(dialog).toContainText('Ổ bi rãnh sâu')
  await expect(dialog).toContainText('6205')
  await expect(dialog).toContainText('SKF')
  for (const [name, value] of Object.entries(contact)) {
    await expect(dialog.locator(`[name="${name}"]`)).toHaveValue(value)
  }
  await expect(dialog.getByRole('checkbox')).toBeChecked()

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(open).toBeFocused()
  await expect(skf).toBeChecked()
  await skf.press('ArrowLeft')
  await expect(nrf).toBeChecked()
  await open.click()
  await expect(dialog).toContainText('NRF')
  await expect(dialog.getByLabel('Họ và tên')).toHaveValue(contact.name)
  await expect(dialog.getByRole('checkbox')).toBeChecked()
  expect(attempts).toBe(1)

  // A retry must use the latest edits and brand, even after an unreadable response.
  await page.route(submissions, (route) => route.fulfill({ status: 502, body: 'Bad gateway' }))
  await dialog.getByLabel('Ghi chú').fill('Đã cập nhật')
  const [retryResponse] = await Promise.all([page.waitForResponse(submissions), send.click()])
  expect(submittedFields(retryResponse.request(), formId)).toMatchObject({
    ...contact,
    note: 'Đã cập nhật',
    productId,
    brandId: await readId(request, 'brands', 'nrf'),
  })
  await expect(dialog.getByRole('alert')).toContainText('Gửi yêu cầu thất bại')
  await expect(dialog.getByLabel('Ghi chú')).toHaveValue('Đã cập nhật')
  await expect(send).toBeEnabled()

  await page.route(submissions, (route) => route.abort())
  await Promise.all([
    page.waitForEvent('requestfailed', (request) => submissions.test(request.url())),
    send.click(),
  ])
  await expect(dialog.getByRole('alert')).toContainText('Gửi yêu cầu thất bại')
  await expect(dialog.getByRole('checkbox')).toBeChecked()
  await expect(send).toBeEnabled()

  await page.keyboard.press('Escape')
  await page.locator('a[href$="/product/phase4-one"]').click()
  await expect(page.getByRole('radio', { name: 'SKF', exact: true })).toBeChecked()
  await open.click()
  await expect(dialog.getByLabel('Họ và tên')).toHaveValue('')
  await expect(dialog.getByRole('checkbox')).not.toBeChecked()

  await page.goBack()
  await expect(nrf).toBeChecked()
  await skf.check()
  await page.reload()
  await expect(nrf).toBeChecked()
})

test('preselects the single available brand and shows it in the quote', async ({ page }) => {
  await page.goto('/product/phase4-one')
  const options = page.getByRole('group', { name: 'Chọn thương hiệu (1)' })
  await expect(options.getByRole('radio')).toHaveCount(1)
  await expect(options.getByRole('radio', { name: 'SKF', exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Yêu cầu báo giá', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Yêu cầu báo giá' })).toContainText('SKF')
})

for (const { prefix, width, emptyBrand, quote, unknownBrand, submit, success } of [
  {
    prefix: '',
    width: 320,
    emptyBrand: /Thương hiệu:\s*Đang cập nhật/,
    quote: /Yêu cầu báo giá/i,
    unknownBrand: /Thương hiệu:\s*Chưa xác định/,
    submit: 'Gửi yêu cầu báo giá',
    success: 'Đã gửi yêu cầu thành công',
  },
  {
    prefix: '/en',
    width: 390,
    emptyBrand: /Brand:\s*Being updated/,
    quote: /Request (a )?Quote/i,
    unknownBrand: /Brand:\s*Not specified/,
    submit: 'Submit quote request',
    success: 'Request submitted successfully',
  },
]) {
  test(`shows the no-brand product and submits on mobile at ${width}px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height: 660 })
    await page.goto(`${prefix}/product/phase4-none`)
    await expect(page.getByText(emptyBrand)).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(0)

    const horizontalOverflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
    await expect.poll(horizontalOverflow).toBeLessThanOrEqual(0)

    const productId = await readId(request, 'products', 'phase4-none')
    const formId = await readQuoteFormId(request)
    await page.route(submissions, (route) =>
      route.fulfill({ status: 201, json: { doc: { id: 1 }, message: 'Created' } }),
    )
    await page.getByRole('button', { name: quote }).click()
    const dialog = page.getByRole('dialog', { name: quote })
    await expect(dialog).toContainText(unknownBrand)
    await expect.poll(horizontalOverflow).toBeLessThanOrEqual(0)
    await fillContact(dialog)

    const [response] = await Promise.all([
      page.waitForResponse(submissions),
      dialog.getByRole('button', { name: submit }).click(),
    ])
    const fields = submittedFields(response.request(), formId)
    expect(fields).toMatchObject({ ...contact, productId })
    expect(fields.brandId ?? '').toBe('')
    await expect(dialog.getByRole('alert')).toContainText(success)
  })
}
