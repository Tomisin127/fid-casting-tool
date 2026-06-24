import { type NextRequest, NextResponse } from "next/server"

/**
 * Relays a signed Farcaster message to a Snapchain hub.
 *
 * The cast is built and signed in the browser with the user's own Ed25519
 * signer (the key registered via KeyGateway), then sent here as protobuf bytes.
 * We forward those bytes verbatim to a hub's `/v1/submitMessage` endpoint.
 *
 * As of 2026 there is no anonymous, free public write endpoint: Snapchain
 * hubs require authentication to prevent spam. The reliable free path is
 * Neynar's free tier (10M credits/month), whose hub accepts the same protobuf
 * octet-stream we already produce. Set NEYNAR_API_KEY to use it. We still try
 * a couple of open community hubs first in case they accept the write.
 *
 * Note: this uses YOUR own onchain-registered signer — it is NOT a Neynar
 * managed signer, so no extra signer setup is required.
 */

type HubTarget = {
  name: string
  url: string
  headers: Record<string, string>
}

function getHubTargets(): HubTarget[] {
  const targets: HubTarget[] = [
    // Open community Snapchain hubs (no auth). These come and go, so they are
    // attempted first but we always fall back to Neynar below.
    {
      name: "snapchain.farcaster.xyz",
      url: "https://snap.farcaster.xyz:3381/v1/submitMessage",
      headers: { "Content-Type": "application/octet-stream" },
    },
    {
      name: "pinata-hub",
      url: "https://hub.pinata.cloud/v1/submitMessage",
      headers: { "Content-Type": "application/octet-stream" },
    },
  ]

  // Neynar free tier — the dependable fallback. Requires NEYNAR_API_KEY.
  const neynarKey = process.env.NEYNAR_API_KEY
  if (neynarKey) {
    targets.push({
      name: "neynar",
      url: "https://hub-api.neynar.com/v1/submitMessage",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-api-key": neynarKey,
      },
    })
  }

  return targets
}

export async function POST(req: NextRequest) {
  const body = await req.arrayBuffer()
  if (body.byteLength === 0) {
    return NextResponse.json({ error: "Empty message body." }, { status: 400 })
  }

  const payload = Buffer.from(body)
  const targets = getHubTargets()
  const attempts: Array<{ hub: string; status?: number; error: string }> = []

  for (const target of targets) {
    try {
      console.log(`[api/submit-cast] Submitting ${payload.byteLength} bytes to ${target.name} (${target.url})`)

      const res = await fetch(target.url, {
        method: "POST",
        headers: target.headers,
        body: payload,
      })

      const text = await res.text()
      let data: unknown
      try {
        data = JSON.parse(text)
      } catch {
        data = { raw: text }
      }

      if (res.ok) {
        console.log(`[api/submit-cast] Cast submitted successfully via ${target.name}`)
        return NextResponse.json({ success: true, hub: target.name, result: data })
      }

      // 4xx means the message itself was rejected (e.g. bad signer, dup) — no
      // point trying other hubs, surface the reason immediately.
      if (res.status >= 400 && res.status < 500) {
        console.error(`[api/submit-cast] ${target.name} rejected message. Status: ${res.status}`, data)
        return NextResponse.json(
          { error: "Hub rejected the message.", hub: target.name, status: res.status, details: data },
          { status: 502 },
        )
      }

      console.warn(`[api/submit-cast] ${target.name} unavailable (status ${res.status}), trying next hub.`)
      attempts.push({ hub: target.name, status: res.status, error: text.slice(0, 200) })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.warn(`[api/submit-cast] Could not reach ${target.name}: ${message}. Trying next hub.`)
      attempts.push({ hub: target.name, error: message })
    }
  }

  const usedNeynar = targets.some((t) => t.name === "neynar")
  const error = usedNeynar
    ? "Could not reach any Farcaster hub."
    : "No working hub available. Add a NEYNAR_API_KEY (free tier) to enable reliable casting."

  console.error(`[api/submit-cast] All hubs failed.`, attempts)
  return NextResponse.json({ error, attempts }, { status: 502 })
}
