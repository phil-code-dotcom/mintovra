import { describe, expect, it } from 'vitest'
import { mintAddressSchema } from './types'

describe('mintAddressSchema', () => {
  it('accepts a valid base58 Solana-style mint address', () => {
    expect(mintAddressSchema.safeParse('11111111111111111111111111111111').success).toBe(true)
  })

  it('rejects invalid or short addresses', () => {
    expect(mintAddressSchema.safeParse('0x123').success).toBe(false)
  })
})
