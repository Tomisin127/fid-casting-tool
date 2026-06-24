import { type NextRequest, NextResponse } from "next/server"

/**
 * Relays a signed Farcaster message to a free public hub.
 *
 * The cast is built and signed in the browser with the user's own Ed25519
 * signer (the key registered via KeyGateway), then sent here as protobuf bytes.
 * We forward it to a free Farcaster hub endpoint. No API key required.
 *
 * Free hub endpoints:
 * - https://hostellum.dozzle.io/submit (Snapchain compatible)
 * - https://hub.farcaster.xyz (Official hub)
 */
const FREE_HUB_ENDPOINT = "https://hostellum.dozzle.io/submit"

export async function POST(req: NextRequest) {
  const body = await req.arrayBuffer()
  if (body.byteLength === 0) {
    return NextResponse.json({ error: "Empty message body." }, { status: 400 })
  }

  try {
    console.log(`[api/submit-cast] Submitting ${body.byteLength} bytes to ${FREE_HUB_ENDPOINT}`)

    const res = await fetch(FREE_HUB_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
      },
      body: Buffer.from(body),
    })

    const text = await res.text()
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }

    if (!res.ok) {
      console.error(`[api/submit-cast] Hub rejected message. Status: ${res.status}`, data)
      return NextResponse.json(
        { error: "Hub rejected the message.", status: res.status, details: data },
        { status: 502 },
      )
    }

    console.log(`[api/submit-cast] Cast submitted successfully`)
    return NextResponse.json({ success: true, result: data })
  } catch (err) {
    console.error(`[api/submit-cast] Error:`, err)
    return NextResponse.json(
      {
        error: "Could not reach hub.",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    )
  }
}
