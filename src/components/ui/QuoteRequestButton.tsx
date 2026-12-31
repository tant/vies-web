'use client'

import { useState, useId, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import type { QuoteProduct } from './QuoteRequestForm'

const QuoteRequestModal = dynamic(
  () => import('./QuoteRequestForm').then((m) => m.QuoteRequestModal),
  { ssr: false },
)

interface QuoteRequestButtonProps extends Omit<QuoteProduct, 'brand'> {
  brands: NonNullable<QuoteProduct['brand']>[]
}

export function QuoteRequestButton({ brands, ...product }: QuoteRequestButtonProps) {
  const t = useTranslations('products')
  const radioGroup = useId()
  const [selectedId, setSelectedId] = useState(brands[0]?.id)
  const [modal, setModal] = useState<'initial' | 'open' | 'closed'>('initial')
  const buttonRef = useRef<HTMLButtonElement>(null)
  const brand = brands.find(({ id }) => id === selectedId) ?? brands[0]

  const handleClose = useCallback(() => {
    setModal('closed')
    requestAnimationFrame(() => buttonRef.current?.focus())
  }, [])

  return (
    <div className="space-y-md">
      {product.quoteFormId !== undefined &&
        (brands.length > 0 ? (
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium text-text">
              {t('chooseBrand', { count: brands.length })}
            </legend>
            <div className="grid max-w-md grid-cols-2 gap-2 sm:grid-cols-3">
              {brands.map(({ id, name }) => (
                <label
                  key={id}
                  className="flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-2 py-3 text-sm wrap-anywhere hover:border-primary has-checked:border-primary has-checked:bg-primary/10 has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                >
                  <input
                    type="radio"
                    name={radioGroup}
                    value={id}
                    checked={id === brand?.id}
                    onChange={() => setSelectedId(id)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0">{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="text-sm text-text-muted">
            {t('brand')}: <span className="text-text">{t('brandUpdating')}</span>
          </p>
        ))}

      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setModal('open')}
        className="inline-flex w-full items-center justify-center rounded-lg bg-accent px-6 py-3 font-semibold text-gray-900 transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-auto"
      >
        {t('requestQuote')}
      </button>

      {modal !== 'initial' && (
        <QuoteRequestModal
          {...product}
          brand={brand}
          isOpen={modal === 'open'}
          onClose={handleClose}
        />
      )}
    </div>
  )
}
