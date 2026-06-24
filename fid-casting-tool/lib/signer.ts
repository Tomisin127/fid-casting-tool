import * as ed from "@noble/ed25519"
import { bytesToHex, hexToBytes } from "viem"

/**
 * Local Ed25519 signer management.
 *
 * The signer is the keypair authorized to publish casts on behalf of an FID.
 * The private key never leaves the browser; we persist it in localStorage keyed
 * by FID so the user can keep posting across sessions without re-registering.
 *
 * NOTE: localStorage is appropriate here only because this is a self-managed,
 * single-user developer tool. The Ed25519 key is a delegated signer (revocable
 * onchain), not the wallet's custody key.
 */

export type StoredSigner = {
  fid: string
  privateKey: `0x${string}`
  publicKey: `0x${string}`
  /** "pending" until the on-chain KeyGateway.add tx is confirmed. */
  status: "pending" | "registered"
  txHash?: `0x${string}`
  createdAt: number
}

const storageKey = (fid: bigint | string) => `farcaster:signer:${fid.toString()}`

export async function generateSigner(fid: bigint): Promise<StoredSigner> {
  const privateKey = ed.utils.randomSecretKey()
  const publicKey = await ed.getPublicKeyAsync(privateKey)
  return {
    fid: fid.toString(),
    privateKey: bytesToHex(privateKey),
    publicKey: bytesToHex(publicKey),
    status: "pending",
    createdAt: Date.now(),
  }
}

export function loadSigner(fid: bigint | string): StoredSigner | null {
  if (typeof window === "undefined") return null
  const raw = window.localStorage.getItem(storageKey(fid))
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredSigner
  } catch {
    return null
  }
}

export function saveSigner(signer: StoredSigner) {
  if (typeof window === "undefined") return
  window.localStorage.setItem(storageKey(signer.fid), JSON.stringify(signer))
}

export function clearSigner(fid: bigint | string) {
  if (typeof window === "undefined") return
  window.localStorage.removeItem(storageKey(fid))
}

export function privateKeyBytes(signer: StoredSigner): Uint8Array {
  return hexToBytes(signer.privateKey)
}
