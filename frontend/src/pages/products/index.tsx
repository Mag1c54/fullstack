import { Button, Input, InputNumber, Segmented, Select, Space, Switch } from 'antd'
import { ProductFormModal } from '@/features/product-form'
import { PRODUCT_CATEGORY_OPTIONS } from '@/shared/lib/dictionaries'
import { FilterBar, JsonDrawer, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { useProductsPage } from './use-products'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'price', label: 'Price' },
  { value: 'rating', label: 'Rating' },
  { value: 'stock', label: 'Stock' },
]

export function ProductsPage() {
  const {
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
  } = useProductsPage()

  return (
    <>
      <PageHeader
        title="Products"
        subtitle="v1 / v2 endpoints with filtering, sorting, search and CRUD."
        extra={
          <Space>
            <Segmented
              value={version}
              onChange={(value) => changeVersion(value as 'v1' | 'v2')}
              options={[
                { label: 'API v1', value: 'v1' },
                { label: 'API v2', value: 'v2' },
              ]}
            />
            {canWrite && (
              <Button type="primary" onClick={openCreate}>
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

      <VersionedDataTable version={version} query={list.query} table={table} columns={columns} scrollX={1200} />

      <ProductFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={save}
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
