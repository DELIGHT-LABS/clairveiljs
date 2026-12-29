import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { evmAddressToBech32 } from "clairveiljs/evm";

export function personalDigest(message) {
  return keccak_256(Buffer.from(`\x19Ethereum Signed Message:\n${Buffer.byteLength(message)}${message}`));
}

export function signedEvmIdentity(prefix) {
  const key = new Uint8Array(32).fill(42);
  const pubKeyHex = Buffer.from(keccak_256(secp256k1.getPublicKey(key, false).slice(1)).slice(-20)).toString("hex");
  const address = evmAddressToBech32(pubKeyHex, prefix);
  const message = `clairveil-root-v1\naddress:${address}\npubkey:${pubKeyHex}`;
  const sig = secp256k1.sign(personalDigest(message), key, { prehash: false, format: "recovered" });
  const signature = Buffer.from([...sig.slice(1), sig[0] + 27]);
  return { address, pubKeyHex, signatureBase64: signature.toString("base64") };
}
