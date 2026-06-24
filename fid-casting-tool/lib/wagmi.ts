import { createConfig, http } from "wagmi"
import { base, optimism } from "wagmi/chains"
import { coinbaseWallet, injected } from "wagmi/connectors"

/**
 * Farcaster's IdRegistry and KeyGateway live on Optimism, so all reads/writes
 * target OP Mainnet. Base is also configured because the Base App / Coinbase
 * Wallet frequently connects there by default — having it in the chain list lets
 * wagmi recognize that state and switch cleanly to Optimism when needed.
 */
export const wagmiConfig = createConfig({
  chains: [optimism, base],
  connectors: [
    coinbaseWallet({
      appName: "Farcaster Poster",
      preference: "all",
    }),
    injected(),
  ],
  transports: {
    [optimism.id]: http(),
    [base.id]: http(),
  },
  ssr: true,
})

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig
  }
}
