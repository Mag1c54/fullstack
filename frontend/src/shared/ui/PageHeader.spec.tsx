import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageHeader } from './PageHeader'

describe('PageHeader', () => {
  it('renders the title and optional subtitle', () => {
    render(<PageHeader title="Products" subtitle="Catalog management" />)

    expect(screen.getByRole('heading', { name: 'Products' })).toBeInTheDocument()
    expect(screen.getByText('Catalog management')).toBeInTheDocument()
  })

  it('renders extra content when provided', () => {
    render(<PageHeader title="Orders" extra={<button type="button">Create order</button>} />)

    expect(screen.getByRole('button', { name: 'Create order' })).toBeInTheDocument()
  })

  it('omits the subtitle when it is not passed', () => {
    const { container } = render(<PageHeader title="Health" />)

    expect(container.querySelector('.page-subtitle')).not.toBeInTheDocument()
  })
})
