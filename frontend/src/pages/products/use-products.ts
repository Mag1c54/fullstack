import { useState } from 'react'
import { usePermissions } from '@/entities/session/model'
import { productsApi } from '@/shared/api/endpoints'
import type { ProductFormValues } from '@/features/product-form'
import { useCrudMutations, useDetailDrawer, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import type { ProductCategory } from '@/shared/types'
import type { Product, ProductListResponse, ProductV2, ProductV2ListResponse } from '@/shared/types/api'
import { productColumns } from './columns'

type ProductFilters = {
  search?: string
  category?: ProductCategory
  minPrice?: number
  maxPrice?: number
  inStock?: boolean
}

export type ProductApiVersion = 'v1' | 'v2'

export function useProductsPage() {
  const { canWrite } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<ProductFormValues, Product>()
  const [version, setVersionState] = useState<ProductApiVersion>('v1')
  const detailDrawer = useDetailDrawer<Product | ProductV2>((id) =>
    version === 'v1' ? productsApi.getV1(id) : productsApi.getV2(id),
  )

  const [filters, setFilters] = useState<ProductFilters>({})
  const [searchDraft, setSearchDraft] = useState('')
  const [categoryDraft, setCategoryDraft] = useState<ProductCategory>()
  const [minPriceDraft, setMinPriceDraft] = useState<number>()
  const [maxPriceDraft, setMaxPriceDraft] = useState<number>()
  const [inStockDraft, setInStockDraft] = useState(false)

  const list = useTableQuery<ProductListResponse | ProductV2ListResponse, Product | ProductV2>({
    table,
    version,
    filters,
    queryKey: (params) => ['products', version, params],
    queryFn: (params) => (version === 'v1' ? productsApi.listV1(params) : productsApi.listV2(params)),
  })

  const { saveMutation, remove, save } = useCrudMutations<ProductFormValues, Product, Product, Product | ProductV2>({
    editor,
    detailDrawer,
    save: (values, editing) => {
      if (editing) {
        return version === 'v1' ? productsApi.updateV1(editing.id, values) : productsApi.updateV2(editing.id, values)
      }
      return version === 'v1' ? productsApi.createV1(values) : productsApi.createV2(values)
    },
    createdMessage: 'Product created',
    updatedMessage: 'Product updated',
    remove: (id) => (version === 'v1' ? productsApi.removeV1(id) : productsApi.removeV2(id)),
    removeSuccessMessage: 'Product deactivated',
    invalidateKeys: [['products']],
    removeBehavior: 'refresh',
  })

  const changeVersion = (nextVersion: ProductApiVersion) => {
    setVersionState(nextVersion)
    table.resetPage()
  }

  const applyFilters = () => {
    table.resetPage()
    setFilters({
      search: searchDraft || undefined,
      category: categoryDraft,
      minPrice: minPriceDraft,
      maxPrice: maxPriceDraft,
      inStock: inStockDraft ? true : undefined,
    })
  }

  const resetFilters = () => {
    setSearchDraft('')
    setCategoryDraft(undefined)
    setMinPriceDraft(undefined)
    setMaxPriceDraft(undefined)
    setInStockDraft(false)
    setFilters({})
    table.resetPage()
  }

  const openCreate = () =>
    editor.openCreate({
      category: 'electronics',
      stock: 0,
      price: 1,
      isActive: true,
    })

  const columns = productColumns({
    canWrite,
    onView: (id) => void detailDrawer.openDetail(id),
    onEdit: (product) =>
      editor.openEdit(product, {
        sku: product.sku,
        name: product.name,
        description: product.description ?? undefined,
        price: Number(product.price),
        stock: product.stock,
        category: product.category,
        rating: product.rating === null ? undefined : Number(product.rating),
        isActive: product.isActive,
      }),
    onRemove: remove,
  })

  return {
    canWrite,
    table,
    editor,
    detailDrawer,
    list,
    columns,
    version,
    changeVersion,
    saveMutation,
    save,
    searchDraft,
    setSearchDraft,
    categoryDraft,
    setCategoryDraft,
    minPriceDraft,
    setMinPriceDraft,
    maxPriceDraft,
    setMaxPriceDraft,
    inStockDraft,
    setInStockDraft,
    applyFilters,
    resetFilters,
    openCreate,
  }
}
