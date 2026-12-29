import type { ClairAddress, Hex, PrivacyMaterial } from "../core/crypto.js";

export type PrefixedHex = `0x${string}`;

export type PrivacyRootSignature = Uint8Array | PrefixedHex;

export interface WalletAdapterLike {
  address?: ClairAddress;
  pubKeyHex?: Hex;
  pubKeyBytes?: Uint8Array;
  shieldedPrefix?: string;
  getAddress?: () => Promise<ClairAddress> | ClairAddress;
  getPubKeyHex?: () => Promise<Hex | Uint8Array> | Hex | Uint8Array;
  signPrivacyRoot?: (
    messageBytes: Uint8Array,
    context?: object
  ) => Promise<PrivacyRootSignature> | PrivacyRootSignature;
  signDirect?: (signDoc: object, context?: object) => Promise<object> | object;
  broadcastSignedTx?: (signedTx: object, context?: object) => Promise<object> | object;
}

export interface WalletAdapter {
  getAddress(): Promise<ClairAddress>;
  getPubKeyHex(): Promise<Hex>;
  signPrivacyRoot(messageBytes: Uint8Array, context?: object): Promise<Uint8Array>;
  signDirect(signDoc: object, context?: object): Promise<object>;
  broadcastSignedTx(signedTx: object, context?: object): Promise<object>;
}

export function createWalletAdapter(input?: WalletAdapterLike): WalletAdapter;
export function derivePrivacyMaterialFromWallet(walletLike: WalletAdapterLike, options?: { accountPrefix?: string; shieldedPrefix?: string }): Promise<PrivacyMaterial>;
export function createKeplrWalletAdapter(input: { keplr: object; chainId: string; address?: ClairAddress; accountPrefix?: string }): WalletAdapter;
export function createOfflineSignerWalletAdapter(input: {
  signer: object;
  address?: ClairAddress;
  accountPrefix?: string;
  signPrivacyRoot: NonNullable<WalletAdapterLike["signPrivacyRoot"]>;
}): WalletAdapter;
