import { NextRequest, NextResponse } from "next/server"
import { createPublicClient, http, fallback } from "viem"
import { optimism } from "viem/chains"

const SIGNED_KEY_REQUEST_VALIDATOR = "0x00000000FC700472606ED4fA22623Acf62c60553"
const KEY_GATEWAY = "0x00000000fC56947c7E7183f8Ca4B62398CaAdf0B"

// Validator ABI for encodeMetadata function (pure, no state changes)
const VALIDATOR_ABI = [
  {
    inputs: [
      {
        components: [
          { name: "requestFid", type: "uint256" },
          { name: "requestSigner", type: "address" },
          { name: "signature", type: "bytes" },
          { name: "deadline", type: "uint256" },
        ],
        name: "metadata",
        type: "tuple",
      },
    ],
    name: "encodeMetadata",
    outputs: [{ name: "", type: "bytes" }],
    stateMutability: "pure",
    type: "function",
  },
] as const

const opClient = createPublicClient({
  chain: optimism,
  transport: fallback([
    http("https://mainnet.optimism.io"),
    http("https://optimism.publicnode.com"),
    http("https://optimism.llamarpc.com"),
  ]),
})

/**
 * Encode signer metadata using the validator contract's encodeMetadata function.
 * This returns the correctly-encoded bytes that KeyGateway.add expects.
 * The client then submits KeyGateway.add directly without needing any API payments.
 */
export async function POST(req: NextRequest) {
  try {
    const { publicKeyHex, fid, deadline, signature, fidOwner } = await req.json()

    if (!publicKeyHex || !fid || !deadline || !signature || !fidOwner) {
      return NextResponse.json(
        { error: "Missing required fields: publicKeyHex, fid, deadline, signature, fidOwner" },
        { status: 400 },
      )
    }

    console.log("[api/register-signer] Encoding metadata with validator contract", {
      fid,
      fidOwner: (fidOwner as string).slice(0, 10),
      deadline,
    })

    // Call the validator contract's encodeMetadata function (pure function, no gas cost)
    // This is the correct way to encode — manual ABI encoding misses the dynamic offset pointer
    const metadata = await opClient.readContract({
      address: SIGNED_KEY_REQUEST_VALIDATOR as `0x${string}`,
      abi: VALIDATOR_ABI,
      functionName: "encodeMetadata",
      args: [
        {
          requestFid: BigInt(fid),
          requestSigner: fidOwner as `0x${string}`,
          signature: signature as `0x${string}`,
          deadline: BigInt(deadline),
        },
      ],
    })

    console.log("[api/register-signer] Encoded metadata length:", (metadata as string).length)

    return NextResponse.json({
      success: true,
      metadata,
      keyGatewayAddress: KEY_GATEWAY,
      publicKey: publicKeyHex,
    })
  } catch (error) {
    console.error("[api/register-signer] error:", error)
    const message = error instanceof Error ? error.message : "Unknown error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
