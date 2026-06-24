"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Fingerprint, Loader2 } from "lucide-react"

export function FidCard({
  fid,
  isLoading,
}: {
  fid: bigint | undefined
  isLoading: boolean
}) {
  const hasFid = fid !== undefined && fid > BigInt(0)

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <Fingerprint className="size-5 text-primary" />
              Your Farcaster ID
            </CardTitle>
            <CardDescription>
              Read from the IdRegistry contract on Optimism via <code className="font-mono">idOf</code>.
            </CardDescription>
          </div>
          <Badge variant="secondary">Step 1</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Resolving FID…
          </div>
        ) : hasFid ? (
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-3xl font-semibold text-foreground">#{fid.toString()}</span>
            <span className="text-sm text-muted-foreground">linked to this wallet</span>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            This wallet does not own a Farcaster FID. Connect the wallet that holds your Farcaster
            account, or register one in a Farcaster client first.
          </div>
        )}
      </CardContent>
    </Card>
  )
}
