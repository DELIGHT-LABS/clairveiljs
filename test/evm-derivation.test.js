import assert from "node:assert/strict";
import { fromBech32 } from "@cosmjs/encoding";
import { EventEmitter } from "node:events";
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

const { vectors } = JSON.parse(readFileSync(new URL("./fixtures/evm-derivation-v1.json", import.meta.url)));
const [first, second] = vectors;
const personal = vector => vector.modes.find(mode => mode.derivation === "personal-sign-v1");
const bytes = hex => Buffer.from(hex, "hex");

const prefixes = {
  accountPrefix: fromBech32(first.address).prefix,
  shieldedPrefix: fromBech32(personal(first).shieldedAddress, 256).prefix
};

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
    test(`EVM personal-sign-v1 ${path} matches the CLI with v=${signature[64]}`, async () => {
      const provider = wallet("0x" + evmAddress.slice(2).toUpperCase(), params => {
        assert.deepEqual(params, ["0x" + Buffer.from(expected.message, "utf8").toString("hex"), evmAddress]);
        return "0x" + signature.toString("hex");
      });
      const account = offset ? evmAddress : undefined;
      const material = await sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider, account });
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

  test(`EVM rejects a public key instead of an EVM account before signing ${path}`, async () => {
    const pubKeyHex = vector.compressedPublicKeyHex;
    const signature = bytes(expected.signatureHex);
    const input = { address, pubKeyHex, signatureBase64: signature.toString("base64") };
    assert.throws(() => sdk.computeRootSeed(address, bytes(pubKeyHex), signature), /20-byte|EVM/i);
    assert.throws(() => sdk.derivePrivacyMaterial(input), /20-byte|EVM/i);
    assert.throws(() => sdk.computeRootSeed(address, bytes(expected.pubKeyHex), Buffer.alloc(65)), /signature/);
    await assert.rejects(sdk.derivePrivacyMaterialFromWallet({
      ...input, signPrivacyRoot: () => assert.fail("unexpected signature request")
    }), /20-byte|EVM/i);
  });
}

test("EVM rejects invalid signatures without retrying or falling back to another method", async () => {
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
    await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider }), name);
    assert.deepEqual(provider.methods.filter(method => method !== "eth_accounts"), ["eth_requestAccounts", "personal_sign"]);
  }
});

test("EVM binds the signature to the exact message and selected account", async () => {
  const key = new Uint8Array(32).fill(42);
  const pubkey = secp256k1.getPublicKey(key, false);
  const account = "0x" + sdk.hexFromBytes(keccak_256(pubkey.slice(1)).slice(-20));
  const message = sdk.buildRootSigningMessage(sdk.evmAddressToBech32(account, prefixes.accountPrefix), account.slice(2));
  for (const [selected, signed] of [[account, message + "\n"], [first.evmAddress, personal(first).message]]) {
    const signature = secp256k1.sign(personalDigest(signed), key, { prehash: false, format: "recovered" });
    const provider = wallet(selected, () => "0x" + sdk.hexFromBytes(signature.slice(1)) + (27 + signature[0]).toString(16));
    await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider }), /signer does not match/i);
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
  let connected = [account, first.evmAddress];
  let removeDuringSigning = false;
  const pinned = sdk.createEip1193WalletAdapter({ account, provider: {
    async request({ method, params }) {
      if (method === "eth_accounts") return connected;
      assert.equal(method, "personal_sign");
      assert.equal(params[1], account);
      if (removeDuringSigning) connected = [first.evmAddress, account];
      return raw;
    }
  } });
  assert.ok(await pinned.signPrivacyRoot(Buffer.from(message)) === normalized);
  connected = [first.evmAddress, account];
  await assert.rejects(pinned.signPrivacyRoot(Buffer.from(message)), /account/);
  connected = [account, first.evmAddress];
  removeDuringSigning = true;
  await assert.rejects(pinned.signPrivacyRoot(Buffer.from(message)), /account changed/);
  await assert.rejects(pinned.signPrivacyRoot(Buffer.from(message)), /account/);
});

test("EVM refuses a mismatched pinned account or a switch during approval", async () => {
  const provider = wallet(first.evmAddress, () => {
    provider.account = second.evmAddress;
    return "0x" + personal(first).signatureHex;
  });
  await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider, account: second.evmAddress }), /account does not match/i);
  assert.deepEqual(provider.methods, ["eth_accounts"]);
  await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider }), /account changed/i);
  assert.deepEqual(provider.methods.slice(1), ["eth_requestAccounts", "personal_sign", "eth_accounts"]);
});

test("EVM ignores stale account snapshots after wallet events and releases its listeners", async () => {
  for (const account of [undefined, first.evmAddress]) {
    for (const event of ["accountsChanged", "chainChanged", "disconnect"]) {
      const provider = new EventEmitter();
      let prompts = 0;
      provider.request = async ({ method }) => {
        if (method === "personal_sign") {
          prompts++;
          return "0x" + personal(first).signatureHex;
        }
        if (prompts) provider.emit(event, event === "accountsChanged" ? [second.evmAddress] : "0x1");
        return [first.evmAddress];
      };
      await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider, account }), /wallet changed/i);
      assert.equal(prompts, 1);
      assert.deepEqual(provider.eventNames(), []);
    }
  }
});

test("EVM checks wallet changes before signing and accepts the initial account grant", async () => {
  const provider = new EventEmitter();
  let prompts = 0;
  provider.request = async ({ method }) => {
    if (method === "personal_sign") {
      prompts++;
      return "0x" + personal(first).signatureHex;
    }
    if (!prompts) provider.emit("accountsChanged", [method === "eth_requestAccounts" ? first.evmAddress : second.evmAddress]);
    return [first.evmAddress];
  };
  await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider, account: first.evmAddress }), /wallet changed/i);
  assert.equal(prompts, 0);
  const result = await sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider });
  assert.equal(result.shieldedAddress, personal(first).shieldedAddress);
  assert.equal(prompts, 1);
  assert.deepEqual(provider.eventNames(), []);
});

test("EVM never retries a rejected personal_sign prompt", async () => {
  const provider = wallet(first.evmAddress, () => { throw Object.assign(new Error("Rejected"), { code: 4001 }); });
  await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...prefixes, provider }), { code: 4001 });
  assert.deepEqual(provider.methods, ["eth_requestAccounts", "personal_sign"]);
});

const clientOptions = { ...prefixes, rpc: "http://localhost:26657", rest: "http://localhost:1317", chainId: "test-1" };

test("native EVM clients reject a different chain's valid EVM root, including disclosures", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const identity = signedEvmIdentity("clair");
  assert.throws(() => client.derivePrivacyAccount(identity), /account prefix/);
  await assert.rejects(client.decodeUserDisclosure({
    ...identity, output: { userDisclosureMode: 2 }
  }), /account prefix/);
  const other = sdk.createClairveilClient({ ...clientOptions, accountPrefix: "clair", shieldedPrefix: "clairs" });
  assert.throws(() => other.derivePrivacyAccount(signedEvmIdentity(prefixes.accountPrefix)), /account prefix/);
});

test("an EVM client cannot build a foreign signing request or reuse foreign wallet material", async () => {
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

test("EVM rejects mixed wallet roots before deposit preparation or a scan without a note store", async () => {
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
  }), /EVM.*rootSeed/);
  await assert.rejects(client.scanWalletNotes({
    material: { ...a, shieldedAddress: b.shieldedAddress }
  }), /EVM.*shielded address/);
  await assert.rejects(client.prepareRelayWithdraw({
    material: { ...a, rootSeed: b.rootSeed, rootSeedHex: b.rootSeedHex, shieldedAddress: b.shieldedAddress },
    chainNowUnix: 100
  }), /EVM.*signature/);
  await assert.rejects(client.scanWalletNotes({
    material: { ...a, signatureBase64: b.signatureBase64 }
  }), /signer does not match/);
  await assert.rejects(client.scanWalletNotes({
    material: { ...a, signatureBase64: undefined, shieldedAddress: b.shieldedAddress }
  }), /EVM.*shielded address/);
});

test("EVM validates and snapshots the supplied root even when the signature was not retained", async () => {
  const options = { accountPrefix: "demo", shieldedPrefix: "priv" };
  const client = sdk.createClairveilClient({ ...clientOptions, ...options });
  const material = sdk.derivePrivacyMaterial({ ...signedEvmIdentity(options.accountPrefix), ...options });
  await assert.rejects(client.prepareDeposit({
    material: { ...material, rootSeed: new Uint8Array(32) }, amount: "1uclair"
  }), /EVM.*rootSeed/);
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

test("native EVM clients check a wallet's chain before requesting any signature", async () => {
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

test("EVM derivation follows the supplied prefixes and matches native and browser clients", async () => {
  for (const options of [{}, { accountPrefix: "demo" }, { accountPrefix: "token", shieldedPrefix: "private" },
    { accountPrefix: prefixes.accountPrefix, shieldedPrefix: "private" }]) {
    const prefix = options.accountPrefix ?? "clair";
    const shielded = options.shieldedPrefix ?? prefix + "s";
    const identity = signedEvmIdentity(prefix);
    const provider = wallet("0x" + identity.pubKeyHex, () => "0x" + Buffer.from(identity.signatureBase64, "base64").toString("hex"));
    const material = await sdk.deriveEvmPrivacyMaterial({ provider, ...options });
    assert.equal(material.address, identity.address);
    assert.equal(sdk.derivePrivacyMaterial({ ...identity, ...options }).shieldedAddress, material.shieldedAddress);
    assert.equal(sdk.createClairveilEvmClient({ ...options, contractAddress: "0x" + "ab".repeat(20) }).shieldedPrefix, shielded);
    assert.equal(fromBech32(material.shieldedAddress, 256).prefix, shielded);
    const { rpc, rest, chainId } = clientOptions;
    const config = { rpc, rest, chainId, ...options };
    for (const client of [sdk.createClairveilClient(config), new ClairveilBrowserClient(config)]) {
      assert.equal(client.derivePrivacyAccount(identity).shielded_address, material.shieldedAddress);
    }
    assert.equal(provider.methods.filter(method => method === "personal_sign").length, 1);
  }
});

test("invalid EVM prefixes are rejected before a wallet request", async () => {
  const provider = wallet(first.evmAddress, () => assert.fail("unexpected prompt"));
  for (const options of [{ accountPrefix: "bad1prefix" }, { shieldedPrefix: "bad1prefix" }]) {
    await assert.rejects(sdk.deriveEvmPrivacyMaterial({ ...options, provider }), /prefix/i);
  }
  assert.deepEqual(provider.methods, []);
});

test("direct EVM derivation verifies the signer and normalizes the same root as the wallet on other prefixes", async () => {
  const browser = new ClairveilBrowserClient({ ...clientOptions, accountPrefix: "clair", shieldedPrefix: "clairs" });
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

test("a profileless EVM client can derive directly from its EVM signing result", async () => {
  const browser = new ClairveilBrowserClient(clientOptions);
  const provider = wallet(first.evmAddress, () => "0x" + personal(first).signatureHex);
  const signed = await browser.signEvmPrivacyRoot({ provider, account: first.evmAddress });
  assert.equal(browser.derivePrivacyAccount(signed).shielded_address, personal(first).shieldedAddress);
  assert.equal(browser.privacyMaterial(signed).shieldedAddress, personal(first).shieldedAddress);
  assert.equal(signed.walletType, "evm");
  assert.throws(() => browser.derivePrivacyAccount({ ...signed, walletType: "cosmos" }), /EVM wallet|EVM account/);
});

test("Cosmos root derivation keeps signArbitrary bytes without EVM recovery processing", () => {
  const pubKeyHex = first.compressedPublicKeyHex;
  const address = sdk.cosmosAddressFromPubKey(pubKeyHex);
  const signature = Buffer.alloc(64, 1);
  const signatureBase64 = signature.toString("base64");
  const identity = { address, pubKeyHex, signatureBase64 };
  const material = sdk.derivePrivacyMaterial(identity);
  assert.ok(material.signatureBase64 === signatureBase64);
  const client = new ClairveilBrowserClient({ ...clientOptions, accountPrefix: "clair", shieldedPrefix: "clairs" });
  assert.equal(client.privacyMaterial(identity).shieldedAddress, material.shieldedAddress);
});

test("all entry points normalize Cosmos key spelling and require an EVM account", () => {
  const client = new ClairveilBrowserClient(clientOptions);
  const cosmos = new ClairveilBrowserClient({ ...clientOptions, accountPrefix: "clair", shieldedPrefix: "clairs" });
  const address = sdk.cosmosAddressFromPubKey(first.compressedPublicKeyHex);
  const expected = `clairveil-root-v1\naddress:${address}\npubkey:${first.compressedPublicKeyHex}`;
  for (const key of [first.compressedPublicKeyHex.toUpperCase(), "0x" + first.compressedPublicKeyHex]) {
    assert.equal(cosmos.buildRootSigningMessage(address, key), expected);
    assert.throws(() => client.buildRootSigningMessage(address, key), /account prefix/);
    assert.throws(() => client.buildRootSigningMessage(first.address, key), /20-byte|EVM/i);
    assert.equal(client.buildRootSigningMessage(first.address, first.evmAddress.toUpperCase()), personal(first).message);
    for (const build of [cosmosMessage, sdk.buildRootSigningMessage]) {
      assert.equal(build(address, key), expected);
      assert.throws(() => build(first.address, key), /20-byte|EVM/i);
      assert.equal(build(first.address, first.evmAddress.toUpperCase()), personal(first).message);
    }
  }
});

test("direct derivation rejects noncanonical EVM addresses before accepting any signature", () => {
  const client = sdk.createClairveilClient(clientOptions);
  for (const address of [first.address.toUpperCase(), " " + first.address, second.address]) {
    for (const signatureBase64 of ["AQID", bytes(personal(first).signatureHex).toString("base64")]) {
      const input = { address, pubKeyHex: personal(first).pubKeyHex, signatureBase64 };
      assert.throws(() => sdk.derivePrivacyMaterial(input));
      assert.throws(() => client.derivePrivacyAccount(input));
    }
  }
});

test("EVM signing through the generic adapter also checks the active account at approval", async () => {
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

test("EVM wallet and browser inputs always derive the canonical root from v=0/1", async () => {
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

test("EVM scans cannot reuse another account's cursor or merge into it with an explicit cursor", async () => {
  const client = sdk.createClairveilClient(clientOptions);
  const [firstMaterial, material] = await Promise.all([first, second].map(vector =>
    sdk.deriveEvmPrivacyMaterial({
      ...prefixes,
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
  const privacyIdentity = createPrivacyIdentity({ rootSeed: material.rootSeed, shieldedPrefix: prefixes.shieldedPrefix });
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
