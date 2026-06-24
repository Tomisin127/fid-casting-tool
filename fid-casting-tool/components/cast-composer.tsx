"use client"

import { useState } from "react"
import { toast } from "sonner"
import { publishCast } from "@/lib/cast"
import type { StoredSigner } from "@/lib/signer"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Send, Loader2, MessageSquare } from "lucide-react"

const MAX_BYTES = 320

function byteLength(text: string) {
  return new TextEncoder().encode(text).length
}

export function CastComposer({ signer }: { signer: StoredSigner | null }) {
  const [text, setText] = useState("")
  const [embedUrl, setEmbedUrl] = useState("")
  const [sending, setSending] = useState(false)

  const ready = signer?.status === "registered"
  const bytes = byteLength(text)
  const overLimit = bytes > MAX_BYTES
  const canSend = ready && text.trim().length > 0 && !overLimit && !sending

  async function handleSend() {
    if (!signer) return
    setSending(true)
    try {
      const { hash } = await publishCast({
        signer,
        text: text.trim(),
        embedUrl: embedUrl.trim() || undefined,
      })
      toast.success("Cast published", { description: `Hash ${hash.slice(0, 14)}…` })
      setText("")
      setEmbedUrl("")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to publish cast."
      toast.error("Could not publish cast", { description: message.slice(0, 180) })
    } finally {
      setSending(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="size-5 text-primary" />
              Compose a Cast
            </CardTitle>
            <CardDescription>
              Signed locally with your Ed25519 key and submitted to a Farcaster hub.
            </CardDescription>
          </div>
          <Badge variant="secondary">Step 3</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="cast-text">Message</Label>
          <Textarea
            id="cast-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={ready ? "What's happening?" : "Register a signer to start posting…"}
            disabled={!ready || sending}
            rows={4}
            className="resize-none"
          />
          <div className="flex justify-end">
            <span className={`text-xs ${overLimit ? "text-destructive" : "text-muted-foreground"}`}>
              {bytes}/{MAX_BYTES} bytes
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="cast-embed">Embed URL (optional)</Label>
          <Input
            id="cast-embed"
            value={embedUrl}
            onChange={(e) => setEmbedUrl(e.target.value)}
            placeholder="https://example.com"
            disabled={!ready || sending}
            inputMode="url"
          />
        </div>

        <Button onClick={handleSend} disabled={!canSend} className="w-full">
          {sending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Publishing…
            </>
          ) : (
            <>
              <Send className="size-4" />
              Publish cast
            </>
          )}
        </Button>

        {!ready && (
          <p className="text-center text-sm text-muted-foreground">
            Complete steps 1 and 2 to enable posting.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
