"use client"

import { useEffect, useState } from "react"
import { useAccount, useReadContract } from "wagmi"
import { ID_REGISTRY, OPTIMISM_CHAIN_ID } from "@/lib/farcaster"
import { loadSigner, type StoredSigner } from "@/lib/signer"
import { ConnectWallet } from "@/components/connect-wallet"
import { FidCard } from "@/components/fid-card"
import { SignerCard } from "@/components/signer-card"
import { CastComposer } from "@/components/cast-composer"
import { Card, CardContent } from "@/components/ui/card"
import { Radio } from "lucide-react"

export function Dashboard() {
  const { address, isConnected } = useAccount()
  const [signer, setSigner] = useState<StoredSigner | null>(null)

  const { data: fidData, isLoading: fidLoading } = useReadContract({
    ...ID_REGISTRY,
    functionName: "idOf",
    args: address ? [address] : undefined,
    chainId: OPTIMISM_CHAIN_ID,
    query: { enabled: Boolean(address) },
  })

  const fid = fidData as bigint | undefined
  const hasFid = fid !== undefined && fid > BigInt(0)

  // Rehydrate any locally stored signer for this FID.
  useEffect(() => {
    if (hasFid && fid) {
      setSigner(loadSigner(fid))
    } else {
      setSigner(null)
    }
  }, [fid, hasFid])

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:py-16">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Radio className="size-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight text-foreground">Cast Composer</h1>
            <p className="text-sm text-muted-foreground">Post to your Farcaster FID from your wallet</p>
          </div>
        </div>
        <ConnectWallet />
      </header>

      {!isConnected ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-secondary">
              <Radio className="size-6 text-muted-foreground" />
            </div>
            <h2 className="text-balance text-xl font-semibold text-foreground">
              Connect a wallet to begin
            </h2>
            <p className="max-w-md text-pretty text-sm text-muted-foreground">
              Connect the Base or Coinbase Wallet that owns your Farcaster account. We&apos;ll read your
              FID from the IdRegistry, register a signer key, and let you publish casts — all from here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <FidCard fid={fid} isLoading={fidLoading} />
          {hasFid && fid && (
            <>
              <SignerCard fid={fid} signer={signer} onSignerChange={setSigner} />
              <CastComposer signer={signer} />
            </>
          )}
        </div>
      )}

      <footer className="mt-auto pt-4 text-center text-xs text-muted-foreground">
        Identity on Optimism · IdRegistry &amp; KeyGateway · Casts via Farcaster hub
      </footer>
    </div>
  )
}
