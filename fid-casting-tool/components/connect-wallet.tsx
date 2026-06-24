"use client"

import { useAccount, useConnect, useDisconnect } from "wagmi"
import { Button } from "@/components/ui/button"
import { Wallet, LogOut } from "lucide-react"

function shorten(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

export function ConnectWallet() {
  const { address, isConnected } = useAccount()
  const { connect, connectors, isPending } = useConnect()
  const { disconnect } = useDisconnect()

  if (isConnected && address) {
    return (
      <div className="flex items-center gap-3">
        <span className="rounded-full bg-secondary px-3 py-1.5 font-mono text-sm text-secondary-foreground">
          {shorten(address)}
        </span>
        <Button variant="outline" size="sm" onClick={() => disconnect()}>
          <LogOut className="size-4" />
          <span className="sr-only sm:not-sr-only">Disconnect</span>
        </Button>
      </div>
    )
  }

  const coinbase = connectors.find((c) => c.id === "coinbaseWalletSDK")
  const primary = coinbase ?? connectors[0]

  return (
    <div className="flex flex-wrap items-center gap-2">
      {primary && (
        <Button onClick={() => connect({ connector: primary })} disabled={isPending}>
          <Wallet className="size-4" />
          {isPending ? "Connecting…" : "Connect Base / Coinbase Wallet"}
        </Button>
      )}
      {connectors
        .filter((c) => c.id !== primary?.id)
        .map((connector) => (
          <Button
            key={connector.uid}
            variant="outline"
            onClick={() => connect({ connector })}
            disabled={isPending}
          >
            {connector.name}
          </Button>
        ))}
    </div>
  )
}
