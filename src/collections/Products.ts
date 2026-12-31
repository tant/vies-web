import type { CollectionConfig } from 'payload'
import { publishedOnly, isAdmin } from '@/lib/payload/access'
import { formatSlug } from '@/lib/payload/slugHook'
import { revalidateHomeData } from '@/lib/payload/hooks/revalidateCache'
import { normalizeProductSku } from '@/lib/payload/productSku'
import {
  preventDeletingProductWithAliases,
  trackProductDraftWrite,
  validateProductWrite,
} from '@/lib/payload/hooks/productWrites'

export const Products: CollectionConfig = {
  slug: 'products',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'sku', 'brand', '_status', 'featured'],
    group: 'Content',
  },
  access: {
    read: publishedOnly,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeOperation: [trackProductDraftWrite],
    beforeChange: [validateProductWrite],
    beforeDelete: [preventDeletingProductWithAliases],
    afterChange: [revalidateHomeData],
    afterDelete: [revalidateHomeData],
  },
  versions: {
    drafts: true,
    maxPerDoc: 10,
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      localized: true,
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        position: 'sidebar',
      },
      hooks: {
        beforeValidate: [formatSlug('name')],
      },
    },
    {
      name: 'sku',
      type: 'text',
      index: true,
      hooks: {
        beforeValidate: [
          ({ value }) => (typeof value === 'string' ? normalizeProductSku(value) : value),
        ],
      },
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'shortDescription',
      type: 'textarea',
      localized: true,
      admin: {
        description: 'Mô tả ngắn hiển thị trên thẻ sản phẩm',
      },
    },
    {
      name: 'description',
      type: 'richText',
      localized: true,
    },
    {
      name: 'brand',
      type: 'relationship',
      relationTo: 'brands',
      hasMany: true,
      index: true,
      hooks: {
        beforeValidate: [({ value }) => (Array.isArray(value) ? [...new Set(value)] : value)],
      },
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'categories',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
    },
    {
      name: 'images',
      type: 'array',
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          required: true,
        },
      ],
    },
    {
      name: 'specifications',
      type: 'array',
      fields: [
        {
          name: 'key',
          type: 'text',
          required: true,
          localized: true,
        },
        {
          name: 'value',
          type: 'text',
          required: true,
          localized: true,
        },
      ],
    },
    {
      name: 'featured',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
      },
    },
  ],
}
