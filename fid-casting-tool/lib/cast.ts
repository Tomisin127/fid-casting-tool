import {
  makeCastAdd,
  NobleEd25519Signer,
  FarcasterNetwork,
  CastType,
  Message,
  MessageData,
} from "@farcaster/core"
import type { StoredSigner } from "@/lib/signer"
import { privateKeyBytes } from "@/lib/signer"

/**
 * Builds a CastAdd message in the browser, signs it with the user's Ed25519
 * signer, and submits the encoded bytes to our /api/submit-cast relay.
 */
export async function publishCast({
  signer,
  text,
  embedUrl,
}: {
  signer: StoredSigner
  text: string
  embedUrl?: string
}): Promise<{ hash: string }> {
  const ed25519Signer = new NobleEd25519Signer(privateKeyBytes(signer))

  const embeds = embedUrl ? [{ url: embedUrl }] : []

  const result = await makeCastAdd(
    {
      text,
      embeds,
      embedsDeprecated: [],
      mentions: [],
      mentionsPositions: [],
      type: CastType.CAST,
    },
    { fid: Number(signer.fid), network: FarcasterNetwork.MAINNET },
    ed25519Signer,
  )

  if (result.isErr()) {
    throw new Error(result.error.message)
  }

  const message = result.value

  // Snapchain expects `dataBytes`; populate it if the message only has `data`.
  if (!message.dataBytes && message.data) {
    message.dataBytes = MessageData.encode(message.data).finish()
  }

  const encoded = Message.encode(message).finish()

  const res = await fetch("/api/submit-cast", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: new Uint8Array(encoded),
  })

  const json = await res.json()
  if (!res.ok || json?.error) {
    throw new Error(json?.error ? formatHubError(json) : "Failed to submit cast.")
  }

  const hashBytes = message.hash
  const hash = "0x" + Buffer.from(hashBytes).toString("hex")
  return { hash }
}

function formatHubError(json: { error: string; details?: unknown; attempts?: unknown }): string {
  if (json.details && typeof json.details === "object") {
    const d = json.details as Record<string, unknown>
    const detail = (d.details as Record<string, unknown>)?.message ?? d.message
    if (detail) return `${json.error} ${String(detail)}`
  }
  return json.error
}
