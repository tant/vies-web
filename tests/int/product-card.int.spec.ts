import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, vi } from 'vitest'
import { ProductCard, type ProductCardData } from '@/components/ui/ProductCard'
import type { Product } from '@/payload-types'

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) =>
    createElement('a', { href }, children),
}))
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => createElement('img', { src, alt }),
}))
vi.mock('@/components/ui/Media', () => ({
  Media: ({ alt }: { alt: string }) => createElement('img', { alt, 'data-media': true }),
}))

function render(product: ProductCardData | Product, locale = 'vi') {
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(createElement(ProductCard, { product, locale }))
  return container
}
const base: ProductCardData = {
  name: 'Vòng bi 6205-Z',
  sku: '6205-Z',
  slug: 'bearing',
  brand: { name: 'Hidden brand' },
}

describe('ProductCard display content', () => {
  it.each([
    ['Vòng bi 6205-z 6205-Z', '6205-Z', 'Vòng bi'],
    [
      '6205-ZZ X6205-Z 6205-Z/ABC 6205-Z_1 6205-Z.1 á6205-Z',
      '6205-Z',
      '6205-ZZ X6205-Z 6205-Z/ABC 6205-Z_1 6205-Z.1 á6205-Z',
    ],
    ['Mỡ LGMT 2', 'LGMT 2', 'Mỡ'],
    ['Bearing A+B (A+B)', 'A+B', 'Bearing ()'],
    ['  Bearing  ', '', 'Bearing'],
  ])('removes only standalone literal SKU in %s', (name, sku, expected) => {
    const product = { ...base, name, sku }
    expect(render(product).querySelectorAll('p')[1].textContent).toBe(expected)
    expect(product.name).toBe(name)
  })

  it.each(['vi', 'en'])('uses locale defaults for empty data (%s)', (locale) => {
    const content = render({ ...base, name: ' ', sku: ' ' }, locale).textContent
    expect(content).toBe(
      locale === 'en'
        ? 'UncategorizedBeing updatedProduct being updated'
        : 'Chưa phân loạiĐang cập nhậtSản phẩm đang cập nhật',
    )
    expect(render(base, locale).querySelectorAll('p')[1].textContent).toBe('Vòng bi')
    expect(render({ ...base, name: '6205-Z' }, locale).querySelectorAll('p')[1].textContent).toBe(
      locale === 'en' ? 'Product being updated' : 'Sản phẩm đang cập nhật',
    )
  })

  it('chooses first populated root and keeps image, type, code, name order', () => {
    const categories = [
      5,
      { id: 2, name: 'Child', parent: 1 },
      { id: 1, name: 'Root' },
      { id: 3, name: 'Other' },
    ]
    const card = render({ ...base, categories, image: { url: '/original.jpg' } })
    expect(card.querySelector('a')?.getAttribute('href')).toBe('/vi/product/bearing')
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/original.jpg')
    expect(card.querySelector('img')?.getAttribute('alt')).toBe(base.name)
    expect(card.textContent).toBe('Root6205-ZVòng bi')
    expect(card.innerHTML).not.toContain('line-clamp')
    expect(card.innerHTML).not.toContain('Hidden brand')
  })

  it.each([undefined, [5], [{ id: 2, name: 'Child', parent: 1 }]])(
    'falls back when root is unavailable',
    (categories) => {
      expect(render({ ...base, categories }).querySelector('p')?.textContent).toBe('Chưa phân loại')
    },
  )

  it('supports full Product and preserves Media/placeholder branches', () => {
    const product = {
      ...base,
      categories: [{ id: 1, name: 'Root' }],
      images: [{ image: { id: 1 } }],
    } as Product
    expect(render(product).querySelector('[data-media]')).not.toBeNull()
    expect(render(product).textContent).toBe('Root6205-ZVòng bi')
    expect(render({ ...product, images: [] }).querySelector('svg')).not.toBeNull()
    expect(render(base).querySelector('svg')).not.toBeNull()
  })
})
