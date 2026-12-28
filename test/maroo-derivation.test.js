import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import * as sdk from "clairveiljs";
import { MemoryNoteStore } from "clairveiljs/note-store";
import { createPrivacyIdentity } from "clairveiljs/wallet-kernel";
import { ClairveilBrowserClient } from "clairveiljs/browser-dapp";
import { buildRootSigningMessage as cosmosMessage } from "clairveiljs/cosmos-client";
import { personalDigest, signedEvmIdentity } from "./helpers/evm-root.js";

const { vectors } = JSON.parse(readFileSync(new URL("../fixtures/maroo-derivation-v1.json", import.meta.url)));
const [first, second] = vectors;
const personal = vector => vector.modes.find(mode => mode.derivation === "personal-sign-v1");
const bytes = hex => Buffer.from(hex, "hex");

function wallet(account, sign) {
  return {
    account,
    methods: [],
    async request({ method, params }) {
      this.methods.push(method);
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [this.account];
      if (method === "personal_sign") return sign(params);
      throw new Error("Unexpected wallet request");
    }
  };
}

for (const vector of vectors) {
  const { address, evmAddress, path } = vector;
  const expected = personal(vector);
  for (const offset of [0, 27]) {
    const signature = bytes(expected.signatureHex);
    signature[64] -= offset;
    test(`Maroo personal-sign-v1 ${path} matches marood with v=${signature[64]}`, async () => {
      const provider = wallet("0x" + evmAddress.slice(2).toUpperCase(), params => {
        assert.deepEqual(params, ["0x" + Buffer.from(expected.message, "utf8").toString("hex"), evmAddress]);
        return "0x" + signature.toString("hex");
      });
      const account = offset ? evmAddress : undefined;
      const material = await sdk.deriveMarooPrivacyMaterial({ provider, account });
      assert.deepEqual(provider.methods, [account ? "eth_accounts" : "eth_requestAccounts", "personal_sign", "eth_accounts"]);
      const seed = sdk.computeRootSeed(address, bytes(expected.pubKeyHex), signature);
      assert.ok(sdk.hexFromBytes(seed) === expected.rootSeedHex, "normalized root seed");
      assert.equal(material.address, address);
      assert.equal(material.pubKeyHex, expected.pubKeyHex);
      assert.equal(material.signingMessage, expected.message);
      assert.equal(sdk.hexFromBytes(personalDigest(material.signingMessage)), expected.digestHex);
      assert.ok(material.signatureBase64 === bytes(expected.signatureHex).toString("base64"), "normalized signature");
      assert.ok(material.rootSeedHex === expected.rootSeedHex, "root seed");
      assert.equal(material.shieldedAddress, expected.shieldedAddress);
      assert.equal(sdk.deriveViewKeys(material.rootSeed).pubKeyHex, expected.viewPublicKeyHex);
      assert.equal(material.disclosurePubKeyHex, expected.disclosurePublicKeyHex);
    });
  }

  test(`Maroo rejects a public key instead of an EVM account before signing ${path}`, async () => {
    const pubKeyHex = vector.compressedPublicKeyHex;
    const signature = bytes(expected.signatureHex);
    const input = { address, pubKeyHex, signatureBase64: signature.toString("base64") };
    assert.throws(() => sdk.computeRootSeed(address, bytes(pubKeyHex), signature), /Maroo/);
    assert.throws(() => sdk.derivePrivacyMaterial(input), /Maroo/);
    assert.throws(() => sdk.computeRootSeed(address, bytes(expected.pubKeyHex), Buffer.alloc(65)), /signature/);
    await assert.rejects(sdk.derivePrivacyMaterialFromWallet({
      ...input, signPrivacyRoot: () => assert.fail("unexpected signature request")
    }), /Maroo/);
  });
}

test("Maroo rejects invalid signatures without retrying or falling back to another method", async () => {
  const sig = personal(first).signatureHex;
  const r = sig.slice(0, 64);
  const s = BigInt("0x" + sig.slice(64, 128));
  const highS = (secp256k1.Point.Fn.ORDER - s).toString(16).padStart(64, "0");
  const flippedV = sig.endsWith("1b") ? "1c" : "1b";
  const withV = v => "0x" + sig.slice(0, -2) + v;
  const cases = {
    unprefixed: sig,
    short: withV(""),
    long: "0x" + sig + "00",
    nonHex: withV("zz"),
    zeroR: "0x" + "00".repeat(32) + sig.slice(64),
    zeroS: "0x" + r + "00".repeat(32) + sig.slice(-2),
    highS: "0x" + r + highS + flippedV,
    wrongParity: withV(flippedV),
    v2: withV("02"),
    v29: withV("1d"),
    v255: withV("ff")
  };
  for (const [name, invalid] of Object.entries(cases)) {
    const provider = wallet(first.evmAddress, () => invalid);
    await assert.rejects(sdk.deriveMarooPrivacyMaterial({ provider }), name);
    assert.deepEqual(provider.methods.filter(method => method !== "eth_accounts"), ["eth_requestAccounts", "personal_sign"]);
  }
});

test("Maroo binds the signature to the exact message and selected account", async () => {
  const key = new Uint8Array(32).fill(42);
  const pubkey = secp256k1.getPublicKey(key, false);
  const account = "0x" + sdk.hexFromBytes(keccak_256(pubkey.slice(1)).slice(-20));
  const message = sdk.buildRootSigningMessage(sdk.evmAddressToBech32(account, "maroo"), account.slice(2));
  for (const [selected, signed] of [[account, message + "\n"], [first.evmAddress, personal(first).message]]) {
    const signature = secp256k1.sign(personalDigest(signed), key, { prehash: false, format: "recovered" });
    const provider = wallet(selected, () => "0x" + sdk.hexFromBytes(signature.slice(1)) + (27 + signature[0]).toString(16));
    await assert.rejects(sdk.deriveMarooPrivacyMaterial({ provider }), /signer does not match/i);
    assert.equal(provider.methods.filter(method => method === "personal_sign").length, 1);
  }
});

test("generic EVM adapters normalize recovery bytes for every chain", async () => {
  const { address, pubKeyHex, signatureBase64 } = signedEvmIdentity("clair");
  const account = "0x" + pubKeyHex;
  const message = sdk.buildRootSigningMessage(address, pubKeyHex);
  const signature = Buffer.from(signatureBase64, "base64");
  const normalized = "0x" + signature.toString("hex");
  signature[64] -= 27;
  const raw = "0x" + signature.toString("hex");
  const adapter = sdk.createEip1193WalletAdapter({ provider: wallet(account, () => raw) });
  assert.ok(await adapter.signPrivacyRoot(Buffer.from(message)) === normalized);
  let connected = [first.evmAddress, account];
  let removeDuringSigning = false;
  const pinned = sdk.createEip1193WalletAdapter({ account, provider: {
    async request({ method, params }) {
      if (method === "eth_accounts") return connected;
      assert.equal(method, "personal_sign");
      assert.equal(params[1], account);
      if (removeDuringSigning) connected = [first.evmAddress];
      return raw;
    }
  } });
  assert.ok(await pinned.signPrivacyRoot(Buffer.from(message)) === normalized);
  removeDuringSigning = true;
  await assert.rejects(pinned.signPrivacyRoot(Buffer.from(message)), /account changed/);
  await assert.rejects(pinned.signPrivacyRoot(Buffer.from(message)), /account/);
});

test("Maroo refuses a mismatched pinned account or a switch during approval", async () => {
  const provider = wallet(first.evmAddress, () => {
    provider.account = second.evmAddress;
    return "0x" + personal(first).signatureHex;
  });
  await assert.rejects(sdk.deriveMarooPrivacyMaterial({ provider, account: second.evmAddress }), /account does not match/i);
  assert.deepEqual(provider.methods, ["eth_accounts"]);
  await assert.rejects(sdk.deriveMarooPrivacyMaterial({ provider }), /account changed/i);
  assert.deepEqual(provider.methods.slice(1), ["eth_requestAccounts", "personal_sign", "eth_accounts"]);
});

test("Maroo never retries a rejected personal_sign prompt", async () => {
  const provider = wallet(first.evmAddress, () => { throw Object.assign(new Error("Rejected"), { code: 4001 }); });
  await assert.rejects(sdk.deriveMarooPrivacyMaterial({ provider }), { code: 4001 });
  assert.deepEqual(provider.methods, ["eth_requestAccounts", "personal_sign"]);
});

const clientOptions = { accountPrefix: "maroo", rpc: "http://localhost:26657", rest: "http://localhost:1317", chainId: "test-1" };

test("native Maroo clients reject a different chain's valid EVM root, including disclosures", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const identity = signedEvmIdentity("clair");
  assert.throws(() => client.derivePrivacyAccount(identity), /account prefix/);
  await assert.rejects(client.decodeUserDisclosure({
    ...identity, output: { userDisclosureMode: 2 }, skipSignerPubKeyCheck: true
  }), /account prefix/);
  const other = sdk.createClairveilClient({ ...clientOptions, accountPrefix: "clair" });
  assert.throws(() => other.derivePrivacyAccount(signedEvmIdentity("maroo")), /account prefix/);
});

test("a Maroo client cannot build a foreign signing request or reuse foreign wallet material", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const browser = new ClairveilBrowserClient(clientOptions);
  const foreign = signedEvmIdentity("clair");
  const material = sdk.derivePrivacyMaterial(foreign);
  client.scanNotes = () => assert.fail("unexpected scan with another chain's root");
  await assert.rejects(client.scanWalletNotes({ material, noteStore: new MemoryNoteStore() }), /account prefix/);
  await assert.rejects(client.prepareDeposit({ material, amount: "1uclair" }), /account prefix/);
  await assert.rejects(client.prepareRelayWithdraw({ material, chainNowUnix: 100 }), /account prefix/);
  assert.throws(() => browser.buildRootSigningMessage(foreign.address, foreign.pubKeyHex), /account prefix/);
});

test("Maroo rejects mixed wallet roots before deposit preparation or a scan without a note store", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const [a, b] = [first, second].map(vector => sdk.derivePrivacyMaterial({
    address: vector.address,
    pubKeyHex: personal(vector).pubKeyHex,
    signatureBase64: bytes(personal(vector).signatureHex).toString("base64")
  }));
  client.buildDepositMessage = () => assert.fail("unexpected deposit with another wallet's root");
  client.scanNotes = () => assert.fail("unexpected scan with another wallet's root");
  await assert.rejects(client.prepareDeposit({
    material: { ...a, rootSeed: b.rootSeed }, amount: "1uclair"
  }), /Maroo.*rootSeed/);
  await assert.rejects(client.scanWalletNotes({
    material: { ...a, shieldedAddress: b.shieldedAddress }
  }), /Maroo.*shielded address/);
  await assert.rejects(client.prepareRelayWithdraw({
    material: { ...a, rootSeed: b.rootSeed, rootSeedHex: b.rootSeedHex, shieldedAddress: b.shieldedAddress },
    chainNowUnix: 100
  }), /Maroo.*signature/);
  await assert.rejects(client.scanWalletNotes({
    material: { ...a, signatureBase64: b.signatureBase64 }
  }), /signer does not match/);
  await assert.rejects(client.scanWalletNotes({
    material: { ...a, signatureBase64: undefined, shieldedAddress: b.shieldedAddress }
  }), /Maroo.*shielded address/);
});

test("Maroo validates and snapshots the supplied root even when the signature was not retained", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const material = sdk.derivePrivacyMaterial(signedEvmIdentity("maroo"));
  client.scanNotes = async ({ rootSeed }) => {
    assert.ok(sdk.hexFromBytes(rootSeed) === material.rootSeedHex);
    return { foundNotes: [] };
  };
  const raw = Buffer.from(material.signatureBase64, "base64");
  raw[64] -= 27;
  for (const signatureBase64 of [raw.toString("base64"), undefined]) {
    const supplied = { ...material, signatureBase64, rootSeed: material.rootSeed.slice() };
    const scan = client.scanWalletNotes({ material: supplied });
    supplied.rootSeed.fill(0);
    const { privacyAccount } = await scan;
    assert.equal(privacyAccount.shielded_address, material.shieldedAddress);
    assert.equal(privacyAccount.root_signature_hash, material.rootSignatureHash);
  }
});

test("native Maroo clients check a wallet's chain before requesting any signature", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  let prompts = 0;
  const cosmos = sdk.createKeplrWalletAdapter({
    chainId: "clair-1", accountPrefix: "clair", keplr: {
      async enable() {},
      async getKey() {
        return { bech32Address: sdk.cosmosAddressFromPubKey(first.compressedPublicKeyHex), pubKey: bytes(first.compressedPublicKeyHex) };
      },
      async signArbitrary() { prompts++; return { signature: Buffer.alloc(64, 1).toString("base64") }; }
    }
  });
  const evm = signedEvmIdentity("clair");
  for (const wallet of [cosmos, {
    ...evm, signPrivacyRoot() { prompts++; return Buffer.from(evm.signatureBase64, "base64"); }
  }]) {
    await assert.rejects(client.deriveWalletPrivacyMaterial(wallet), /account prefix/);
  }
  assert.equal(prompts, 0);
});

test("Maroo roots require clairs before signing or deriving a shielded address", async () => {
  const identity = signedEvmIdentity("maroo");
  const client = sdk.createClairveilClient({ ...clientOptions, shieldedPrefix: "maroos" });
  assert.throws(() => client.derivePrivacyAccount(identity), /clairs/);
  assert.throws(() => sdk.derivePrivacyMaterial({ ...identity, shieldedPrefix: "maroos" }), /clairs/);
  await assert.rejects(client.deriveWalletPrivacyMaterial({
    ...identity, signPrivacyRoot: () => assert.fail("unexpected signature request")
  }), /clairs/);
});

test("direct EVM derivation verifies the signer and normalizes the same root as the wallet on other prefixes", async () => {
  const browser = new ClairveilBrowserClient({ ...clientOptions, accountPrefix: "clair" });
  const identity = signedEvmIdentity("clair");
  const account = "0x" + identity.pubKeyHex;
  const raw = Buffer.from(identity.signatureBase64, "base64");
  raw[64] -= 27;
  const provider = wallet(account, () => "0x" + raw.toString("hex"));
  const signed = await browser.signEvmPrivacyRoot({ provider, account });
  const input = { ...identity, walletType: "evm", signatureBase64: raw.toString("base64") };
  const expected = sdk.derivePrivacyMaterial(identity);
  assert.ok(signed.signatureBase64 === identity.signatureBase64);
  assert.deepEqual(browser.derivePrivacyAccount(input), browser.derivePrivacyAccount(signed));
  assert.ok(browser.privacyMaterial(input).signatureBase64 === identity.signatureBase64);
  assert.ok(sdk.hexFromBytes(sdk.computeRootSeed(input.address, bytes(input.pubKeyHex), raw)) === expected.rootSeedHex);
  assert.ok(sdk.derivePrivacyMaterial(input).rootSeedHex === expected.rootSeedHex);
  assert.throws(() => sdk.derivePrivacyMaterial({ ...input, address: sdk.evmAddressToBech32(first.evmAddress, "clair") }), /account/);
  assert.throws(() => browser.derivePrivacyAccount({ ...input, pubKeyHex: first.compressedPublicKeyHex }), /20-byte/);
  assert.throws(() => browser.privacyMaterial({ ...input, signatureBase64: "AQID" }), /65-byte/);
  raw[64] ^= 1;
  assert.throws(() => sdk.computeRootSeed(input.address, bytes(input.pubKeyHex), raw), /signer does not match/);
  assert.throws(() => browser.derivePrivacyAccount({ ...input, signatureBase64: raw.toString("base64") }), /signer does not match/);
});

test("a profileless Maroo client can derive directly from its EVM signing result", async () => {
  const browser = new ClairveilBrowserClient(clientOptions);
  const provider = wallet(first.evmAddress, () => "0x" + personal(first).signatureHex);
  const signed = await browser.signEvmPrivacyRoot({ provider, account: first.evmAddress });
  assert.equal(browser.derivePrivacyAccount(signed).shielded_address, personal(first).shieldedAddress);
  assert.equal(browser.privacyMaterial(signed).shieldedAddress, personal(first).shieldedAddress);
  assert.equal(signed.walletType, "evm");
  assert.throws(() => browser.derivePrivacyAccount({ ...signed, walletType: "cosmos" }), /requires an EVM wallet/);
});

test("Cosmos root derivation keeps signArbitrary bytes without EVM recovery processing", () => {
  const pubKeyHex = first.compressedPublicKeyHex;
  const address = sdk.cosmosAddressFromPubKey(pubKeyHex);
  const signature = Buffer.alloc(64, 1);
  const signatureBase64 = signature.toString("base64");
  const identity = { address, pubKeyHex, signatureBase64 };
  const material = sdk.derivePrivacyMaterial(identity);
  assert.ok(material.signatureBase64 === signatureBase64);
  const client = new ClairveilBrowserClient({ ...clientOptions, accountPrefix: "clair" });
  assert.equal(client.privacyMaterial(identity).shieldedAddress, material.shieldedAddress);
});

test("all entry points normalize Cosmos key spelling and require a Maroo EVM account", () => {
  const client = new ClairveilBrowserClient(clientOptions);
  const cosmos = new ClairveilBrowserClient({ ...clientOptions, accountPrefix: "clair" });
  const address = sdk.cosmosAddressFromPubKey(first.compressedPublicKeyHex);
  const expected = `clairveil-root-v1\naddress:${address}\npubkey:${first.compressedPublicKeyHex}`;
  for (const key of [first.compressedPublicKeyHex.toUpperCase(), "0x" + first.compressedPublicKeyHex]) {
    assert.equal(cosmos.buildRootSigningMessage(address, key), expected);
    assert.throws(() => client.buildRootSigningMessage(address, key), /account prefix/);
    assert.throws(() => client.buildRootSigningMessage(first.address, key), /Maroo/);
    assert.equal(client.buildRootSigningMessage(first.address, first.evmAddress.toUpperCase()), personal(first).message);
    for (const build of [cosmosMessage, sdk.buildRootSigningMessage]) {
      assert.equal(build(address, key), expected);
      assert.throws(() => build(first.address, key), /Maroo/);
      assert.equal(build(first.address, first.evmAddress.toUpperCase()), personal(first).message);
    }
  }
});

test("direct derivation rejects noncanonical Maroo addresses before accepting any signature", () => {
  const client = sdk.createClairveilClient(clientOptions);
  for (const address of [first.address.toUpperCase(), " " + first.address, second.address]) {
    for (const signatureBase64 of ["AQID", bytes(personal(first).signatureHex).toString("base64")]) {
      const input = { address, pubKeyHex: personal(first).pubKeyHex, signatureBase64 };
      assert.throws(() => sdk.derivePrivacyMaterial(input));
      assert.throws(() => client.derivePrivacyAccount(input));
    }
  }
});

test("Maroo signing through the generic adapter also checks the active account at approval", async () => {
  const message = Buffer.from(personal(first).message);
  for (const account of [undefined, first.evmAddress]) {
    const provider = wallet(first.evmAddress, () => {
      provider.account = second.evmAddress;
      return "0x" + personal(first).signatureHex;
    });
    const adapter = sdk.createEip1193WalletAdapter({ provider, account });
    await assert.rejects(adapter.signPrivacyRoot(message), /account changed/);
    assert.equal(provider.methods.filter(m => m === "personal_sign").length, 1);
    if (account) {
      await assert.rejects(adapter.signPrivacyRoot(message), /account/);
      assert.equal(provider.methods.filter(m => m === "personal_sign").length, 1);
    }
  }
});

test("Maroo wallet and browser inputs always derive the canonical root from v=0/1", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const browser = new ClairveilBrowserClient({
    ...clientOptions, transport: "evm", evmPrivacyPrecompileAddress: "0x100000000000000000000000000000000000000b"
  });
  for (const vector of vectors) {
    const expected = personal(vector);
    const raw = bytes(expected.signatureHex);
    raw[64] -= 27;
    const input = { address: vector.address, pubKeyHex: expected.pubKeyHex, signatureBase64: raw.toString("base64") };
    const provider = wallet(vector.evmAddress, () => "0x" + raw.toString("hex"));
    const signed = await browser.signEvmPrivacyRoot({ provider, account: vector.evmAddress });
    assert.deepEqual(provider.methods, ["eth_accounts", "personal_sign", "eth_accounts"]);
    assert.ok(signed.signatureBase64 === bytes(expected.signatureHex).toString("base64"));
    assert.equal(browser.derivePrivacyAccount(signed).shielded_address, expected.shieldedAddress);
    const viaWallet = await client.deriveWalletPrivacyMaterial({
      ...input, signPrivacyRoot: async () => raw
    });
    for (const material of [viaWallet, browser.privacyMaterial(input), sdk.derivePrivacyMaterial(input)]) {
      assert.ok(material.signatureBase64 === bytes(expected.signatureHex).toString("base64"));
      assert.ok(material.rootSeedHex === expected.rootSeedHex);
      assert.equal(material.shieldedAddress, expected.shieldedAddress);
    }
    assert.equal(browser.derivePrivacyAccount(input).shielded_address, expected.shieldedAddress);
    assert.equal(client.derivePrivacyAccount(input).shielded_address, expected.shieldedAddress);
  }
});

test("Maroo scans cannot reuse another account's cursor or merge into it with an explicit cursor", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const [firstMaterial, material] = await Promise.all([first, second].map(vector =>
    sdk.deriveMarooPrivacyMaterial({
      provider: wallet(vector.evmAddress, () => "0x" + personal(vector).signatureHex)
    })
  ));
  const scanCursor = { source: "privacy_scan", nextCursor: { height: 44, globalSequence: 3, outputIndex: 1 } };
  const starts = [];
  client.scanNotes = async ({ after }) => {
    starts.push(after?.height ?? 0);
    return { foundNotes: [], scanCursor };
  };
  const noteStore = new MemoryNoteStore({ owner: firstMaterial.shieldedAddress });
  await client.scanWalletNotes({ material: firstMaterial, noteStore });
  await client.scanWalletNotes({ material: firstMaterial, noteStore });
  const saved = await noteStore.load();
  await assert.rejects(client.scanWalletNotes({ material, noteStore }), /note store/i);
  await assert.rejects(client.scanWalletNotes({ material, noteStore, after: scanCursor.nextCursor }), /note store/i);
  const privacyIdentity = createPrivacyIdentity({ rootSeed: material.rootSeed, shieldedPrefix: "clairs" });
  await assert.rejects(client.scanWalletNotes({ privacyIdentity, noteStore }), /note store/i);
  for (const partial of [
    { ...material, pubKeyHex: undefined },
    { ...material, address: undefined, pubKeyHex: undefined }
  ]) {
    await assert.rejects(client.scanWalletNotes({ material: partial, noteStore }), /note store/i);
  }
  assert.deepEqual(await noteStore.load(), saved);
  const cosmosStore = new MemoryNoteStore({ owner: first.address });
  await assert.rejects(client.scanWalletNotes({ material: firstMaterial, noteStore: cosmosStore }), /note store/i);
  await cosmosStore.save({ scanCursor });
  await assert.rejects(client.scanWalletNotes({ material: firstMaterial, noteStore: cosmosStore }), /note store/i);
  await client.scanWalletNotes({ material, noteStore: new MemoryNoteStore() });
  assert.deepEqual(starts.map(Number), [0, 44, 0]);
  const shared = new MemoryNoteStore();
  const results = await Promise.allSettled([firstMaterial, material].map(root =>
    client.scanWalletNotes({ material: root, noteStore: shared })));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.match(results.find(result => result.status === "rejected").reason.message, /note store/i);
});
