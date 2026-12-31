export const normalizeProductSku = (sku: string | null | undefined): string | null =>
  sku?.trim() || null
