import { createPublicClient, fallback, http, type Address } from "viem"
import { optimism } from "viem/chains"
import {
  idRegistryABI,
  ID_REGISTRY_ADDRESS,
  keyGatewayABI,
  KEY_GATEWAY_ADDRESS,
} from "@farcaster/core"

export { KEY_GATEWAY_ADDRESS }

/**
 * Farcaster contract layer.
 *
 * Identity lives on Optimism (chainId 10):
 *  - IdRegistry  -> maps a wallet address to an FID  (read: `idOf`)
 *  - KeyGateway  -> registers an Ed25519 signer key for your FID (`add`)
 *
 * Casts themselves are NOT onchain. They are signed off-chain with the
 * Ed25519 key registered above and submitted to a Farcaster hub.
 */

export const OPTIMISM_CHAIN_ID = optimism.id // 10

export const ID_REGISTRY = {
  address: ID_REGISTRY_ADDRESS as Address,
  abi: idRegistryABI,
} as const

export const KEY_GATEWAY = {
  address: KEY_GATEWAY_ADDRESS as Address,
  abi: keyGatewayABI,
} as const

/**
 * EIP-712 typed data used by the SignedKeyRequestValidator. The FID owner signs
 * this to prove they authorize the new Ed25519 key. These values are fixed for
 * the validator deployed on Optimism mainnet.
 */
export const SIGNED_KEY_REQUEST_VALIDATOR =
  "0x00000000fc700472606ed4fa22623acf62c60553" as const as Address

export const SIGNED_KEY_REQUEST_DOMAIN = {
  name: "Farcaster SignedKeyRequestValidator",
  version: "1",
  chainId: OPTIMISM_CHAIN_ID,
  verifyingContract: SIGNED_KEY_REQUEST_VALIDATOR,
} as const

export const SIGNED_KEY_REQUEST_TYPES = {
  SignedKeyRequest: [
    { name: "requestFid", type: "uint256" },
    { name: "key", type: "bytes" },
    { name: "deadline", type: "uint256" },
  ],
} as const

/**
 * A read-only client pinned to Optimism, used regardless of the wallet's chain.
 * Uses a fallback across several public RPCs so simulation/gas-estimation does
 * not silently fail (and get misreported as a revert) when one endpoint is down
 * or rate-limited.
 */
export const optimismClient = createPublicClient({
  chain: optimism,
  transport: fallback([
    http("https://mainnet.optimism.io"),
    http("https://optimism.publicnode.com"),
    http("https://optimism.llamarpc.com"),
    http("https://1rpc.io/op"),
  ]),
})

/** Returns the FID owned by `address`, or 0n if the address owns no FID. */
export async function getFidForAddress(address: Address): Promise<bigint> {
  const fid = await optimismClient.readContract({
    ...ID_REGISTRY,
    functionName: "idOf",
    args: [address],
  })
  return fid as bigint
}

/** Returns the number of keys registered to an FID (used to confirm a key was added). */
export async function keyExistsForFid(fid: bigint, keyHex: `0x${string}`) {
  try {
    // keyDataOf returns the on-chain key metadata; state 1 == added/active
    const result = (await optimismClient.readContract({
      address: "0x00000000Fc1237824fb747aBDE0FF18990E59b7e",
      abi: [
        {
          inputs: [
            { name: "fid", type: "uint256" },
            { name: "key", type: "bytes" },
          ],
          name: "keys",
          outputs: [
            { name: "state", type: "uint8" },
            { name: "keyType", type: "uint32" },
          ],
          stateMutability: "view",
          type: "function",
        },
      ],
      functionName: "keys",
      args: [fid, keyHex],
    })) as [number, number]
    return result[0] === 1
  } catch {
    return false
  }
}
