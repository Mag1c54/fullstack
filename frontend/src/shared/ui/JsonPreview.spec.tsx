import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { JsonPreview } from './JsonPreview'

describe('JsonPreview', () => {
  it('renders formatted JSON inside the pre element', () => {
    const value = { id: 1, nested: { ok: true } }
    const { container } = render(<JsonPreview value={value} />)

    expect(container.querySelector('.pre-json')?.textContent).toBe(JSON.stringify(value, null, 2))
  })

  it('renders the backend error message instead of JSON', () => {
    render(<JsonPreview error={{ response: { data: { message: 'Access denied' } } }} />)

    expect(screen.getByText('Access denied')).toBeInTheDocument()
  })
})
