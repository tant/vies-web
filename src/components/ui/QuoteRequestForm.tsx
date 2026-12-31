'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { XIcon, CheckCircleIcon, XCircleIcon, LoadingSpinner } from '@/components/layout/icons'

export interface QuoteProduct {
  productId: number
  brand?: { id: number; name: string }
  quoteFormId?: number | null
  productName: string
  productSku?: string
  locale: string
}

interface QuoteRequestModalProps extends QuoteProduct {
  isOpen: boolean
  onClose: () => void
}

interface FormData {
  name: string
  phone: string
  email: string
  quantity: string
  note: string
}

interface FormErrors {
  name?: string
  phone?: string
  email?: string
  consent?: string
}

interface ToastState {
  type: 'success' | 'error' | null
  message: string
  detail?: string
}

// Vietnamese mobile phone regex: 10 digits starting with 03x, 05x, 07x, 08x, 09x
const vnPhoneRegex = /^(0[35789])(\d{8})$/

const validatePhone = (phone: string): boolean => {
  const cleaned = phone.replace(/[\s-]/g, '')
  return vnPhoneRegex.test(cleaned)
}

const validateEmail = (email: string): boolean => {
  if (!email) return true // Optional field
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
}

function QuoteRequestForm({
  productId,
  productName,
  productSku,
  brand,
  locale,
  quoteFormId,
  isOpen,
  onClose,
}: QuoteRequestModalProps) {
  const t = useTranslations('forms')
  const tAria = useTranslations('aria')
  const tProducts = useTranslations('products')

  const [formData, setFormData] = useState<FormData>({
    name: '',
    phone: '',
    email: '',
    quantity: '',
    note: '',
  })

  const [errors, setErrors] = useState<FormErrors>({})
  const [consent, setConsent] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toast, setToast] = useState<ToastState>({ type: null, message: '' })
  const pending = useRef(false)
  const toastRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isOpen && toast.type) toastRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, toast])

  // Auto-dismiss success toast after 5 seconds
  useEffect(() => {
    if (isOpen && toast.type === 'success') {
      const timer = setTimeout(() => {
        setToast({ type: null, message: '' })
        onClose?.()
      }, 5000)
      return () => clearTimeout(timer)
    }
  }, [toast.type, isOpen, onClose])

  const validateForm = useCallback((): boolean => {
    const newErrors: FormErrors = {}

    if (!formData.name.trim()) {
      newErrors.name = t('validation.required')
    }

    if (!formData.phone.trim()) {
      newErrors.phone = t('validation.required')
    } else if (!validatePhone(formData.phone)) {
      newErrors.phone = t('validation.invalidPhone')
    }

    if (formData.email && !validateEmail(formData.email)) {
      newErrors.email = t('validation.invalidEmail')
    }

    if (!consent) newErrors.consent = t('consent.required')

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }, [consent, formData, t])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (pending.current || toast.type === 'success') return
    setToast({ type: null, message: '' })
    if (!validateForm()) return

    pending.current = true
    setIsSubmitting(true)

    try {
      let formId = quoteFormId
      if (formId === undefined) {
        const formLookup = await fetch('/api/forms?where[title][equals]=Quote Request&limit=1')
        if (!formLookup.ok) throw new Error()
        const formLookupData = await formLookup.json()
        formId = formLookupData.docs?.[0]?.id
      }
      if (!formId || !Number.isSafeInteger(formId) || formId < 1) throw new Error()

      const response = await fetch(`/api/form-submissions?locale=${encodeURIComponent(locale)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form: formId,
          submissionData: [
            { field: 'name', value: formData.name },
            { field: 'phone', value: formData.phone },
            { field: 'email', value: formData.email || '' },
            { field: 'quantity', value: formData.quantity || '' },
            { field: 'note', value: formData.note || '' },
            { field: 'productName', value: productName },
            { field: 'productSku', value: productSku || '' },
            ...(quoteFormId !== undefined
              ? [{ field: 'productId', value: String(productId) }]
              : []),
            ...(quoteFormId !== undefined && brand
              ? [{ field: 'brandId', value: String(brand.id) }]
              : []),
          ],
        }),
      })

      const result = await response.json()
      if (response.ok && Number.isSafeInteger(result?.doc?.id) && result.doc.id > 0) {
        setToast({
          type: 'success',
          message: t('toast.success'),
          detail: t('toast.successDetail'),
        })
        // Reset form
        setFormData({ name: '', phone: '', email: '', quantity: '', note: '' })
        setConsent(false)
      } else {
        const error = result?.errors?.[0]
        const path = error?.data?.errors?.[0]?.path
        const detail =
          path === 'brandId'
            ? t('quoteRequest.brandUnavailable')
            : path === 'productId'
              ? t('quoteRequest.productUnavailable')
              : error?.message || result?.message
        setToast({
          type: 'error',
          message: t('toast.error'),
          detail:
            response.status >= 400 && response.status < 500 && typeof detail === 'string'
              ? detail
              : t('toast.errorDetail'),
        })
      }
    } catch {
      setToast({ type: 'error', message: t('toast.error'), detail: t('toast.errorDetail') })
    } finally {
      pending.current = false
      setIsSubmitting(false)
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
    // Clear error on change
    if (errors[name as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }))
    }
  }

  return (
    <div className="p-6">
      {/* Form Header */}
      <h2 id="modal-title" className="text-xl font-bold text-text mb-4">
        {t('quoteRequest.title')}
      </h2>

      <dl className="mb-6 space-y-2 rounded-lg bg-gray-50 p-4 text-sm wrap-anywhere">
        <div className="flex flex-wrap gap-x-1">
          <dt className="text-text-muted">{t('quoteRequest.product')}:</dt>
          <dd className="font-medium text-text">{productName}</dd>
        </div>
        {productSku && (
          <div className="flex flex-wrap gap-x-1">
            <dt className="text-text-muted">{tProducts('sku')}:</dt>
            <dd className="font-medium text-text">{productSku}</dd>
          </div>
        )}
        {quoteFormId !== undefined && (
          <div className="flex flex-wrap gap-x-1">
            <dt className="text-text-muted">{tProducts('brand')}:</dt>
            <dd className="font-medium text-text">
              {brand?.name ?? t('quoteRequest.brandUnknown')}
            </dd>
          </div>
        )}
      </dl>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Name Field */}
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-text mb-1">
            {t('quoteRequest.name')} <span className="text-error">*</span>
          </label>
          <input
            type="text"
            id="name"
            name="name"
            value={formData.name}
            onChange={handleChange}
            placeholder={t('quoteRequest.namePlaceholder')}
            className={`w-full px-4 py-3 border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary ${
              errors.name ? 'border-error' : 'border-border'
            }`}
            aria-required="true"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'name-error' : undefined}
          />
          {errors.name && (
            <p role="alert" id="name-error" className="text-error text-sm mt-1">
              {errors.name}
            </p>
          )}
        </div>

        {/* Phone Field */}
        <div>
          <label htmlFor="phone" className="block text-sm font-medium text-text mb-1">
            {t('quoteRequest.phone')} <span className="text-error">*</span>
          </label>
          <input
            type="tel"
            id="phone"
            name="phone"
            value={formData.phone}
            onChange={handleChange}
            placeholder={t('quoteRequest.phonePlaceholder')}
            className={`w-full px-4 py-3 border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary ${
              errors.phone ? 'border-error' : 'border-border'
            }`}
            aria-required="true"
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? 'phone-error' : undefined}
          />
          {errors.phone && (
            <p role="alert" id="phone-error" className="text-error text-sm mt-1">
              {errors.phone}
            </p>
          )}
        </div>

        {/* Email Field (optional) */}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-text mb-1">
            {t('quoteRequest.email')}
          </label>
          <input
            type="text"
            inputMode="email"
            autoComplete="email"
            id="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder={t('quoteRequest.emailPlaceholder')}
            className={`w-full px-4 py-3 border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary ${
              errors.email ? 'border-error' : 'border-border'
            }`}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
          />
          {errors.email && (
            <p role="alert" id="email-error" className="text-error text-sm mt-1">
              {errors.email}
            </p>
          )}
        </div>

        {/* Quantity Field (optional) */}
        <div>
          <label htmlFor="quantity" className="block text-sm font-medium text-text mb-1">
            {t('quoteRequest.quantity')}
          </label>
          <input
            type="number"
            id="quantity"
            name="quantity"
            value={formData.quantity}
            onChange={handleChange}
            placeholder={t('quoteRequest.quantityPlaceholder')}
            min="1"
            className="w-full px-4 py-3 border border-border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary"
          />
        </div>

        {/* Notes Field (optional) */}
        <div>
          <label htmlFor="note" className="block text-sm font-medium text-text mb-1">
            {t('quoteRequest.notes')}
          </label>
          <textarea
            id="note"
            name="note"
            value={formData.note}
            onChange={handleChange}
            placeholder={t('quoteRequest.notesPlaceholder')}
            rows={3}
            className="w-full px-4 py-3 border border-border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary resize-none"
          />
        </div>

        {/* Consent (PDPD - Nghị định 13/2023) */}
        <div className="flex items-start gap-2">
          <input
            type="checkbox"
            id="consent"
            name="consent"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked)
              setErrors((prev) => ({ ...prev, consent: undefined }))
            }}
            aria-invalid={!!errors.consent}
            aria-describedby={errors.consent ? 'consent-error' : undefined}
            className="mt-1 h-4 w-4 shrink-0 accent-primary"
            aria-required="true"
          />
          <label htmlFor="consent" className="text-sm text-text-muted leading-snug">
            {t.rich('consent.label', {
              link: (chunks) => (
                <Link
                  href="/privacy"
                  target="_blank"
                  className="text-primary underline hover:no-underline"
                >
                  {chunks}
                </Link>
              ),
            })}
          </label>
        </div>

        {errors.consent && (
          <p role="alert" id="consent-error" className="text-sm text-error">
            {errors.consent}
          </p>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting || toast.type === 'success'}
          className="w-full px-6 py-3 bg-accent text-gray-900 font-semibold rounded-lg hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <LoadingSpinner className="w-5 h-5" />
              {t('quoteRequest.submitting')}
            </>
          ) : (
            t('quoteRequest.submit')
          )}
        </button>
        {/* Toast Notification */}
        {toast.type && (
          <div
            ref={toastRef}
            className={`p-4 rounded-lg ${
              toast.type === 'success' ? 'bg-success' : 'bg-error'
            } text-white`}
            role="alert"
          >
            <div className="flex items-start gap-3">
              {toast.type === 'success' ? (
                <CheckCircleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="flex-1">
                <p className="font-medium">{toast.message}</p>
                {toast.detail && <p className="text-sm opacity-90 mt-1">{toast.detail}</p>}
              </div>
              <button
                type="button"
                onClick={() => setToast({ type: null, message: '' })}
                className="flex-shrink-0 hover:opacity-80"
                aria-label={tAria('dismiss')}
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  )
}

export function QuoteRequestModal(props: QuoteRequestModalProps) {
  const { isOpen, onClose } = props
  const tAria = useTranslations('aria')
  const modalRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = modalRef.current
    if (!isOpen || !dialog) return

    dialog.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
    }
  }, [isOpen])

  return (
    <dialog
      ref={modalRef}
      aria-labelledby="modal-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return

        const items = event.currentTarget.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled, textarea:enabled, a[href]',
        )
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto rounded-lg bg-white shadow-xl backdrop:bg-black/50"
    >
      <div className="relative">
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="absolute right-2 top-2 grid size-10 place-items-center rounded-lg text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-primary"
          aria-label={tAria('close')}
        >
          <XIcon className="size-6" />
        </button>
        <QuoteRequestForm {...props} />
      </div>
    </dialog>
  )
}
