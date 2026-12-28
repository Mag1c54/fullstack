import { useState } from 'react'
import { Button, Input, InputNumber, Segmented, Select, Space, Switch } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { productsApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { ProductFormModal, type ProductFormValues } from '@/features/product-form'
import { useApiMutation, useDetailDrawer, useEditorModal, useTableState } from '@/shared/hooks'
import { PRODUCT_CATEGORY_OPTIONS } from '@/shared/lib/dictionaries'
import { DataTable, FilterBar, JsonDrawer, PageHeader, SortControls } from '@/shared/ui'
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

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'price', label: 'Price' },
  { value: 'rating', label: 'Rating' },
  { value: 'stock', label: 'Stock' },
]

export function ProductsPage() {
  const { canWrite } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<ProductFormValues, Product>()
  const [version, setVersion] = useState<'v1' | 'v2'>('v1')
  const detailDrawer = useDetailDrawer<Product | ProductV2>((id) =>
    version === 'v1' ? productsApi.getV1(id) : productsApi.getV2(id),
  )

  const [filters, setFilters] = useState<ProductFilters>({})
  const [searchDraft, setSearchDraft] = useState('')
  const [categoryDraft, setCategoryDraft] = useState<ProductCategory>()
  const [minPriceDraft, setMinPriceDraft] = useState<number>()
  const [maxPriceDraft, setMaxPriceDraft] = useState<number>()
  const [inStockDraft, setInStockDraft] = useState(false)

  const params = {
    page: table.page,
    limit: table.limit,
    ...filters,
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery<ProductListResponse | ProductV2ListResponse>({
    queryKey: ['products', version, params],
    queryFn: () => (version === 'v1' ? productsApi.listV1(params) : productsApi.listV2(params)),
  })

  const saveMutation = useApiMutation({
    mutationFn: (values: ProductFormValues) => {
      if (editor.editing) {
        return version === 'v1'
          ? productsApi.updateV1(editor.editing.id, values)
          : productsApi.updateV2(editor.editing.id, values)
      }
      return version === 'v1' ? productsApi.createV1(values) : productsApi.createV2(values)
    },
    successMessage: editor.editing ? 'Product updated' : 'Product created',
    invalidateKeys: [['products']],
    onSuccess: (product) => {
      editor.closeAfterSave()
      if (detailDrawer.open && detailDrawer.detail?.id === product.id) void detailDrawer.refresh()
    },
  })

  const removeMutation = useApiMutation({
    mutationFn: (id: number) => (version === 'v1' ? productsApi.removeV1(id) : productsApi.removeV2(id)),
    successMessage: 'Product deactivated',
    invalidateKeys: [['products']],
    onSuccess: (_product, id) => {
      if (detailDrawer.open && detailDrawer.detail?.id === id) void detailDrawer.refresh()
    },
  })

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

  const rows: (Product | ProductV2)[] =
    version === 'v1'
      ? ((listQuery.data as ProductListResponse | undefined)?.data ?? [])
      : ((listQuery.data as ProductV2ListResponse | undefined)?.items ?? [])

  const total =
    version === 'v1'
      ? ((listQuery.data as ProductListResponse | undefined)?.meta.total ?? 0)
      : ((listQuery.data as ProductV2ListResponse | undefined)?.pagination.total ?? 0)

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
    onRemove: (id) => removeMutation.mutate(id),
  })

  return (
    <>
      <PageHeader
        title="Products"
        subtitle="v1 / v2 endpoints with filtering, sorting, search and CRUD."
        extra={
          <Space>
            <Segmented
              value={version}
              onChange={(v) => {
                setVersion(v as 'v1' | 'v2')
                table.resetPage()
              }}
              options={[
                { label: 'API v1', value: 'v1' },
                { label: 'API v2', value: 'v2' },
              ]}
            />
            {canWrite && (
              <Button
                type="primary"
                onClick={() =>
                  editor.openCreate({
                    category: 'electronics',
                    stock: 0,
                    price: 1,
                    isActive: true,
                  })
                }
              >
                Create product
              </Button>
            )}
          </Space>
        }
      />

      <FilterBar>
        <Input.Search
          placeholder="Search name/description"
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          onSearch={applyFilters}
          allowClear
          style={{ width: 240 }}
        />
        <Select
          placeholder="Category"
          allowClear
          options={PRODUCT_CATEGORY_OPTIONS}
          value={categoryDraft}
          onChange={setCategoryDraft}
          style={{ width: 160 }}
        />
        <InputNumber
          placeholder="Min price"
          min={0}
          value={minPriceDraft}
          onChange={(v) => setMinPriceDraft(v ?? undefined)}
          style={{ width: 120 }}
        />
        <InputNumber
          placeholder="Max price"
          min={0}
          value={maxPriceDraft}
          onChange={(v) => setMaxPriceDraft(v ?? undefined)}
          style={{ width: 120 }}
        />
        <Space>
          <span className="text-muted">In stock</span>
          <Switch checked={inStockDraft} onChange={setInStockDraft} />
        </Space>
        <SortControls
          options={sortOptions}
          sortBy={table.sortBy}
          order={table.order}
          onSortByChange={table.setSortBy}
          onOrderChange={table.setOrder}
        />
        <Button type="primary" onClick={applyFilters}>
          Apply
        </Button>
        <Button onClick={resetFilters}>Reset</Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={rows}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1200}
        pagination={{ ...table.pagination, total }}
      />

      <ProductFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => saveMutation.mutate(values)}
      />

      <JsonDrawer
        open={detailDrawer.open}
        title={detailDrawer.detail ? `Product #${detailDrawer.detail.id}` : 'Product'}
        onClose={detailDrawer.close}
        data={detailDrawer.detail}
        loading={detailDrawer.loading}
        error={detailDrawer.error}
        onRetry={() => void detailDrawer.refresh()}
      />
    </>
  )
}
