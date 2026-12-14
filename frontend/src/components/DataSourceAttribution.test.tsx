/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSourceAttribution } from './DataSourceAttribution'

afterEach(cleanup)

describe('DataSourceAttribution', () => {
  it('links CoinGecko credits and leaves other provider labels unchanged', () => {
    const { rerender } = render(<DataSourceAttribution source="coingecko" />)

    expect(screen.getByText('Data provided by')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'CoinGecko' })).toHaveAttribute(
      'href',
      'https://www.coingecko.com/en/api',
    )

    rerender(<DataSourceAttribution source="helius" />)

    expect(screen.getByText('Source: helius')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
