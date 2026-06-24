"use client"

import { useState } from "react"
import { useAccount, useConfig, useSignTypedData, useSwitchChain, useWriteContract } from "wagmi"
import { getChainId } from "wagmi/actions"
import { BaseError, ContractFunctionRevertedError, encodeAbiParameters, encodeFunctionData } from "viem"
import { signedKeyRequestValidatorABI } from "@farcaster/core"
import { useWalletClient } from "wagmi"
import { toast } from "sonner"
import {
  OPTIMISM_CHAIN_ID,
  SIGNED_KEY_REQUEST_DOMAIN,
  SIGNED_KEY_REQUEST_TYPES,
  getFidForAddress,
  KEY_GATEWAY,
  KEY_GATEWAY_ADDRESS,
  optimismClient,
} from "@/lib/farcaster"
import { generateSigner, saveSigner, clearSigner, type StoredSigner } from "@/lib/signer"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { KeyRound, Loader2, CheckCircle2, Trash2, ExternalLink } from "lucide-react"

// SignedKeyRequestMetadata tuple expected by KeyGateway.add's metadata arg.
/**
 * Maps KeyRegistry / SignedKeyRequestValidator custom errors to human messages.
 * These are the names that come back when `KeyGateway.add` reverts.
 */
function mapContractError(errorName: string): string | null {
  switch (errorName) {
    case "InvalidSignature":
    case "Unauthorized":
      return "The wallet signature could not be verified on-chain. If you're using a smart-contract wallet (e.g. Coinbase Smart Wallet), it must be deployed on Optimism before it can register a signer — send a tiny transaction on Optimism first, then try again."
    case "InvalidState":
      return "This key is already registered for your FID. Remove the local key and refresh, or revoke it in a Farcaster client first."
    case "InvalidMetadata":
      return "The key request metadata was rejected on-chain (FID ownership or deadline mismatch)."
    case "ExceededMaximum":
      return "Your FID has reached the maximum number of registered keys."
    case "ValidatorNotFound":
      return "No validator is registered for this key/metadata type."
    default:
      return null
  }
}

/** Walks a viem error chain to surface the true on-chain revert reason. */
function extractRevertReason(err: unknown): string {
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError)
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName
      if (name) {
        const mapped = mapContractError(name)
        return mapped ?? `Reverted with ${name}.`
      }
      if (revert.reason) return revert.reason
    }
    return err.shortMessage || err.message
  }
  return err instanceof Error ? err.message : "Unknown error"
}

/** Polls the connector's active chain until it matches `target` or times out. */
async function waitForChain(
  config: Parameters<typeof getChainId>[0],
  target: number,
  timeoutMs: number,
) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (getChainId(config) === target) return true
    await new Promise((r) => setTimeout(r, 400))
  }
  return getChainId(config) === target
}

export function SignerCard({
  fid,
  signer,
  onSignerChange,
}: {
  fid: bigint
  signer: StoredSigner | null
  onSignerChange: (signer: StoredSigner | null) => void
}) {
  const { address } = useAccount()
  const config = useConfig()
  const { signTypedDataAsync } = useSignTypedData()
  const { switchChainAsync } = useSwitchChain()
  const { writeContractAsync } = useWriteContract()
  const { data: walletClient } = useWalletClient()
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<string>("")

  const isRegistered = signer?.status === "registered"

  async function handleRegister() {
    if (!address) return
    setBusy(true)
    try {
      // The wallet (e.g. Base App) often sits on Base. Switch to OP Mainnet and
      // verify the change actually landed before sending the transaction — some
      // wallets resolve the switch promise before the active chain updates.
      if (getChainId(config) !== OPTIMISM_CHAIN_ID) {
        setStep("Switch your wallet to Optimism…")
        await switchChainAsync({ chainId: OPTIMISM_CHAIN_ID })

        const switched = await waitForChain(config, OPTIMISM_CHAIN_ID, 15000)
        if (!switched) {
          throw new Error(
            "Please switch your wallet network to Optimism (OP Mainnet) and try again.",
          )
        }
      }

      // Confirm the connected wallet still owns this FID. The validator requires
      // requestSigner == the FID owner, so a stale/changed account silently
      // reverts as "InvalidSignature".
      setStep("Verifying FID ownership…")
      const owner = await getFidForAddress(address)
      console.log("[v0] connected address:", address, "owns fid:", owner.toString(), "expected:", fid.toString())
      if (owner !== fid) {
        throw new Error(
          `This wallet owns FID ${owner.toString() || "none"}, not #${fid.toString()}. Connect the wallet that owns the FID.`,
        )
      }

      setStep("Generating signer key…")
      const newSigner = await generateSigner(fid)
      const pubKeyHex = `0x${Buffer.from(newSigner.publicKey).toString("hex")}`

      // Deadline 24 hours in the future
      const now = Math.floor(Date.now() / 1000)
      const deadline = now + 86400

      setStep("Sign the key request in your wallet…")
      const signature = await signTypedDataAsync({
        domain: SIGNED_KEY_REQUEST_DOMAIN,
        types: SIGNED_KEY_REQUEST_TYPES,
        primaryType: "SignedKeyRequest",
        message: {
          requestFid: fid,
          key: newSigner.publicKey,
          deadline: BigInt(deadline),
        },
      })

      setStep("Encoding metadata…")
      // Encode metadata using the correct ABI from @farcaster/core
      const metadata = encodeAbiParameters(signedKeyRequestValidatorABI[12].inputs, [
        {
          requestFid: fid,
          requestSigner: address,
          signature,
          deadline: BigInt(deadline),
        },
      ])

      if (!walletClient) {
        throw new Error("Wallet client not available")
      }

      setStep("Confirm the on-chain transaction…")
      // Build transaction data manually and send via wallet client
      const data = encodeFunctionData({
        abi: KEY_GATEWAY.abi,
        functionName: "add",
        args: [1, newSigner.publicKey, 1, metadata],
      })

      const txHash = await walletClient.sendTransaction({
        to: KEY_GATEWAY_ADDRESS as `0x${string}`,
        data,
        chain: { id: OPTIMISM_CHAIN_ID },
      })

      const pending: StoredSigner = { ...newSigner, status: "pending", txHash }
      saveSigner(pending)
      onSignerChange(pending)

      setStep("Waiting for confirmation…")
      const receipt = await optimismClient.waitForTransactionReceipt({ hash: txHash })

      if (receipt.status !== "success") {
        throw new Error("Key registration transaction reverted.")
      }

      const registered: StoredSigner = { ...pending, status: "registered" }
      saveSigner(registered)
      onSignerChange(registered)
      toast.success("Signer registered", {
        description: "Your Ed25519 key is now authorized to post for this FID.",
      })
    } catch (err) {
      console.log("[v0] registration error:", err)
      const message = extractRevertReason(err)
      toast.error("Could not register signer", { description: message })
    } finally {
      setBusy(false)
      setStep("")
    }
  }

  function handleRemove() {
    clearSigner(fid)
    onSignerChange(null)
    toast.info("Local signer removed", {
      description: "The on-chain key is still active until you revoke it in a Farcaster client.",
    })
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-5 text-primary" />
              Signer Key
            </CardTitle>
            <CardDescription>
              An Ed25519 key authorized via the KeyGateway contract. Required to sign casts.
            </CardDescription>
          </div>
          <Badge variant="secondary">Step 2</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isRegistered ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <CheckCircle2 className="size-4 text-primary" />
              Signer registered and ready
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs text-muted-foreground">Public key</p>
              <p className="break-all font-mono text-xs text-foreground">{signer.publicKey}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {signer.txHash && (
                <a
                  href={`https://optimistic.etherscan.io/tx/${signer.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                >
                  View registration tx
                  <ExternalLink className="size-3.5" />
                </a>
              )}
              <Button variant="ghost" size="sm" className="ml-auto" onClick={handleRemove}>
                <Trash2 className="size-4" />
                Remove local key
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground text-pretty">
              This generates a new keypair, asks your wallet to sign a SignedKeyRequest, then submits{" "}
              <code className="font-mono">KeyGateway.add</code> on Optimism. The private key stays in your
              browser.
            </p>
            {signer?.status === "pending" && (
              <p className="text-sm text-muted-foreground">
                A registration is pending confirmation. You can retry if it failed.
              </p>
            )}
            <Button onClick={handleRegister} disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {step || "Working…"}
                </>
              ) : (
                <>
                  <KeyRound className="size-4" />
                  Register signer
                </>
              )}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}
