import { toBech32 } from "@cosmjs/encoding";
import {
  buildRootSigningMessage,
  defaultAccountPrefix,
  derivePrivacyMaterial,
  hexFromBytes,
  normalizeHex,
  bytesFromHex
} from "../core/crypto.js";
import {
  base64FromBytes,
  bytesFromBase64,
  hash160,
  utf8Bytes
} from "../core/browser-crypto.js";

function normalizePubKeyHex(value) {
  return normalizeHex(value instanceof Uint8Array ? hexFromBytes(value) : value, "transparent pubkey");
}

function normalizeSignatureBytes(signature) {
  if (signature instanceof Uint8Array) return Uint8Array.from(signature);
  if (typeof signature === "string" && signature.startsWith("0x")) {
    return bytesFromHex(signature, "privacy root signature");
  }
  throw new Error("privacy root signature must be bytes or hex prefixed with 0x");
}

export function createWalletAdapter(input = {}) {
  if (!input || typeof input !== "object") {
    throw new Error("wallet adapter input is required");
  }

  const getAddress = input.getAddress
    ? () => input.getAddress()
    : async () => {
      if (!input.address) throw new Error("wallet adapter address is required");
      return String(input.address);
    };

  const getPubKeyHex = input.getPubKeyHex
    ? async () => normalizePubKeyHex(await input.getPubKeyHex())
    : async () => normalizePubKeyHex(input.pubKeyHex ?? input.pubKeyBytes);

  return {
    async getAddress() {
      return String(await getAddress()).trim();
    },

    async getPubKeyHex() {
      return getPubKeyHex();
    },

    async signPrivacyRoot(messageBytes, context = {}) {
      if (typeof input.signPrivacyRoot !== "function") {
        throw new Error("wallet adapter signPrivacyRoot(messageBytes) is required");
      }
      return normalizeSignatureBytes(await input.signPrivacyRoot(messageBytes, context));
    },

    async signDirect(signDoc, context = {}) {
      if (!input.signDirect) {
        throw new Error("wallet adapter signDirect(signDoc) is not available");
      }
      return input.signDirect(signDoc, context);
    },

    async broadcastSignedTx(signedTx, context = {}) {
      if (!input.broadcastSignedTx) {
        throw new Error("wallet adapter broadcastSignedTx(signedTx) is not available");
      }
      return input.broadcastSignedTx(signedTx, context);
    }
  };
}

export async function derivePrivacyMaterialFromWallet(walletLike, options = {}) {
  const wallet = createWalletAdapter(walletLike);
  const address = await wallet.getAddress();
  const pubKeyHex = await wallet.getPubKeyHex();
  const prefixes = {
    accountPrefix: options.accountPrefix,
    shieldedPrefix: options.shieldedPrefix ?? walletLike?.shieldedPrefix
  };
  const signingMessage = buildRootSigningMessage(address, pubKeyHex, prefixes);
  const messageBytes = utf8Bytes(signingMessage);
  const signature = await wallet.signPrivacyRoot(messageBytes, {
    address,
    pubKeyHex,
    signingMessage
  });
  return derivePrivacyMaterial({
    address,
    pubKeyHex,
    signatureBase64: base64FromBytes(signature),
    ...prefixes
  });
}

export function createKeplrWalletAdapter({ keplr, chainId, address, accountPrefix = defaultAccountPrefix } = {}) {
  if (!keplr) {
    throw new Error("keplr instance is required");
  }
  if (!chainId) {
    throw new Error("chainId is required for Keplr wallet adapter");
  }

  async function key() {
    await keplr.enable(chainId);
    const resolved = await keplr.getKey(chainId);
    if (address && resolved.bech32Address !== address) {
      throw new Error(`Keplr address mismatch: expected ${address}, got ${resolved.bech32Address}`);
    }
    if (!resolved.bech32Address.startsWith(`${accountPrefix}1`)) {
      throw new Error(`Keplr address prefix mismatch: expected ${accountPrefix}`);
    }
    return resolved;
  }

  return createWalletAdapter({
    async getAddress() {
      return (await key()).bech32Address;
    },

    async getPubKeyHex() {
      return hexFromBytes((await key()).pubKey);
    },

    async signPrivacyRoot(_messageBytes, { signingMessage } = {}) {
      if (!keplr.signArbitrary) {
        throw new Error("Keplr signArbitrary is required for Clairveil root signing");
      }
      const resolved = await key();
      if (resolved.bech32Address !== toBech32(accountPrefix, hash160(resolved.pubKey))) {
        throw new Error("Keplr Cosmos address must match the wallet public key. Use keplr.ethereum for EVM signing.");
      }
      const signature = await keplr.signArbitrary(chainId, resolved.bech32Address, signingMessage);
      return bytesFromBase64(signature.signature, "Keplr arbitrary signature");
    },

    async signDirect(signDoc) {
      if (!keplr.signDirect) {
        throw new Error("Keplr signDirect is required");
      }
      const resolved = await key();
      return keplr.signDirect(
        chainId,
        resolved.bech32Address,
        signDoc,
        {
          preferNoSetFee: true,
          preferNoSetMemo: true
        }
      );
    }
  });
}

export function createOfflineSignerWalletAdapter({
  signer,
  address,
  accountPrefix = defaultAccountPrefix,
  signPrivacyRoot
} = {}) {
  if (!signer) {
    throw new Error("CosmJS offline signer is required");
  }
  if (typeof signPrivacyRoot !== "function") {
    throw new Error("offline signer adapter requires signPrivacyRoot for Clairveil root signing");
  }

  async function account() {
    const accounts = await signer.getAccounts();
    if (!Array.isArray(accounts) || accounts.length === 0) {
      throw new Error("offline signer returned no accounts");
    }
    const selected = address
      ? accounts.find(candidate => candidate.address === address)
      : accounts[0];
    if (!selected) {
      throw new Error(`offline signer has no account ${address}`);
    }
    if (!selected.address.startsWith(`${accountPrefix}1`)) {
      throw new Error(`offline signer address prefix mismatch: expected ${accountPrefix}`);
    }
    if (!selected.pubkey) {
      throw new Error("offline signer account pubkey is required");
    }
    return selected;
  }

  return createWalletAdapter({
    async getAddress() {
      return (await account()).address;
    },

    async getPubKeyHex() {
      return hexFromBytes((await account()).pubkey);
    },

    signPrivacyRoot,

    async signDirect(signDoc) {
      if (typeof signer.signDirect !== "function") {
        throw new Error("offline signer does not support signDirect");
      }
      return signer.signDirect((await account()).address, signDoc);
    }
  });
}
