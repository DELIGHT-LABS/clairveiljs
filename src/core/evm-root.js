import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { concatBytes, hexFromBytes, utf8Bytes } from "./browser-crypto.js";

// Only personal_sign roots use this encoding. Cosmos, transactions and
// typed-data signatures retain their own byte formats.
export function verifyEvmRootSignature(message, signature, accountHex) {
  if (signature.length !== 65) throw new Error("personal_sign requires a 65-byte signature");
  const v = signature[64];
  const parity = v === 27 || v === 28 ? v - 27 : v;
  if (parity !== 0 && parity !== 1) throw new Error("Invalid personal_sign recovery byte");
  const prefix = utf8Bytes(`\x19Ethereum Signed Message:\n${message.length}`);
  const digest = keccak_256(concatBytes(prefix, message));
  let recovered;
  try {
    const parsed = secp256k1.Signature.fromBytes(signature.subarray(0, 64), "compact");
    if (parsed.hasHighS()) throw new Error();
    const publicKey = parsed.addRecoveryBit(parity).recoverPublicKey(digest).toBytes(false);
    recovered = hexFromBytes(keccak_256(publicKey.subarray(1)).subarray(12));
  } catch {
    throw new Error("Invalid personal_sign signature");
  }
  if (recovered !== accountHex) throw new Error("Privacy root signer does not match the selected EVM account");
  const normalized = Uint8Array.from(signature);
  normalized[64] = parity + 27;
  return normalized;
}
