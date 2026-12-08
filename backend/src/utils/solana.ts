import { ValidationError } from './errors.js';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MINT_ADDRESS_LENGTH = 44;

export function isValidMintAddress(address: string): boolean {
  if (typeof address !== 'string') return false;
  if (address.length < 32 || address.length > MINT_ADDRESS_LENGTH) return false;

  for (const char of address) {
    if (!BASE58_ALPHABET.includes(char)) return false;
  }

  return true;
}

export function validateMintAddress(address: string): string {
  if (!isValidMintAddress(address)) {
    throw new ValidationError('Invalid Solana mint address format');
  }
  return address;
}

export type SolanaMintAddress = string & { readonly __brand: unique symbol };

export function asMintAddress(address: string): SolanaMintAddress {
  validateMintAddress(address);
  return address as SolanaMintAddress;
}