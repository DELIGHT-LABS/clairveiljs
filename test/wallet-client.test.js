import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { fromBech32 } from "@cosmjs/encoding";
import { cosmosAddressFromPubKey } from "clairveiljs/cosmos-client";
import { signedEvmIdentity } from "./helpers/evm-root.js";
import {
  ClairveilBrowserClient,
  resolveActiveClairveilWebClientProfile,
  validateClairveilWebClientConfig
} from "clairveiljs/browser-dapp";
import {
  buildDepositMaterial,
  createKeplrWalletAdapter,
  derivePrivacyMaterialFromWallet,
  CURVE_BASE,
  deriveSpendKeys,
  deriveViewKeys,
  encodeShieldedAddress
} from "clairveiljs/core";
import { createEvmContractAdapter } from "clairveiljs/evm";
import { fixtureTestOptions, readFixture } from "./helpers.js";

const validClairsRecipient = encodeShieldedAddress(CURVE_BASE, CURVE_BASE, {
  shieldedPrefix: "clairs"
});
const canonicalDepositProofHex = `${"40"}${"00".repeat(31)}${"40"}${"00".repeat(63)}${"40"}${"00".repeat(35)}${"40"}${"00".repeat(31)}`;

function browserClient(options = {}) {
  return new ClairveilBrowserClient({
    rpc: "http://127.0.0.1:26657",
    rest: "http://127.0.0.1:1317",
    chainId: "clairveil-local-3",
    accountPrefix: "clair",
    shieldedPrefix: "clairs",
    denom: "uclair",
    ...options
  });
}

function allowCosmosProtocolPreflight(client) {
  client.cosmos.assertProtocolPreflight = async () => ({});
  return client;
}

function webCosmosProfile(overrides = {}) {
  return {
    id: "clairveil-cosmos-test",
    label: "Clairveil Cosmos Test",
    chainName: "Clairveil Cosmos Test",
    transport: "cosmos",
    wallet: "keplr",
    rpc: "http://127.0.0.1:26657",
    rest: "http://127.0.0.1:1317",
    chainId: "clairveil-local-3",
    accountPrefix: "clair",
    shieldedPrefix: "clairs",
    denom: "uclair",
    displayDenom: "CLAIR",
    coinDecimals: 6,
    proverUrl: "http://127.0.0.1:8080",
    keplrCoinType: 118,
    gasPriceStep: { low: 0.01, average: 0.025, high: 0.04 },
    keplrChainInfo: {
      chainId: "clairveil-local-3",
      chainName: "Clairveil Cosmos Test",
      rpc: "http://127.0.0.1:26657",
      rest: "http://127.0.0.1:1317",
      bip44: { coinType: 118 },
      bech32Config: {
        bech32PrefixAccAddr: "clair",
        bech32PrefixAccPub: "clairpub",
        bech32PrefixValAddr: "clairvaloper",
        bech32PrefixValPub: "clairvaloperpub",
        bech32PrefixConsAddr: "clairvalcons",
        bech32PrefixConsPub: "clairvalconspub"
      },
      currencies: [{ coinDenom: "CLAIR", coinMinimalDenom: "uclair", coinDecimals: 6 }],
      feeCurrencies: [{
        coinDenom: "CLAIR",
        coinMinimalDenom: "uclair",
        coinDecimals: 6,
        gasPriceStep: { low: 0.01, average: 0.025, high: 0.04 }
      }],
      stakeCurrency: { coinDenom: "CLAIR", coinMinimalDenom: "uclair", coinDecimals: 6 },
      features: []
    },
    ...overrides
  };
}

function webEvmProfile(overrides = {}) {
  return {
    id: "clairveil-evm-test",
    label: "Clairveil EVM Test",
    chainName: "Clairveil EVM Test",
    transport: "evm",
    wallet: "metamask",
    rpc: "http://127.0.0.1:26657",
    rest: "http://127.0.0.1:1317",
    chainId: "clairveil-local-3",
    accountPrefix: "clair",
    shieldedPrefix: "clairs",
    denom: "uclair",
    displayDenom: "CLAIR",
    coinDecimals: 6,
    proverUrl: "http://127.0.0.1:8080",
    evmRpc: "http://127.0.0.1:8545",
    evmChainId: "0x539",
    evmChainName: "Clairveil EVM Test",
    evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900",
    evmDepositMode: "payable-exact-value",
    evmNativeDenom: "uclair",
    evmGasLimit: "0x989680",
    evmSendGasLimit: "0x5208",
    ...overrides
  };
}

test("browser deposit provider resolution is fenced to the active profile transport", () => {
  const evmProvider = async () => ({});
  const cosmosProvider = async () => ({});
  const evmClient = browserClient({
    profile: webEvmProfile(),
    depositProofProvider: evmProvider
  });
  const cosmosClient = browserClient({
    profile: webCosmosProfile(),
    depositProofProvider: cosmosProvider
  });
  const evmUrlClient = browserClient({
    profile: webEvmProfile({ depositProofUrl: "https://deposit.example/prove" })
  });
  const cosmosUrlClient = browserClient({
    profile: webCosmosProfile({ depositProofUrl: "https://deposit.example/prove" })
  });

  assert.equal(evmClient.depositProofProvider(undefined, "evm"), evmProvider);
  assert.equal(cosmosClient.depositProofProvider(undefined, "cosmos"), cosmosProvider);
  for (const provider of [undefined, async () => ({})]) {
    assert.throws(
      () => evmClient.depositProofProvider(provider, "cosmos"),
      /wallet type cosmos does not match active profile transport evm/
    );
    assert.throws(
      () => cosmosClient.depositProofProvider(provider, "evm"),
      /wallet type evm does not match active profile transport cosmos/
    );
  }
  assert.throws(
    () => evmUrlClient.depositProofProvider(undefined, "cosmos"),
    /wallet type cosmos does not match active profile transport evm/
  );
  assert.throws(
    () => cosmosUrlClient.depositProofProvider(undefined, "evm"),
    /wallet type evm does not match active profile transport cosmos/
  );
});

test("profileless constructor deposit provider stays bound to the default Cosmos transport", async () => {
  let constructorProviderCalls = 0;
  let constructorProviderRequest = null;
  const client = allowCosmosProtocolPreflight(browserClient({
    depositProofProvider: async request => {
      constructorProviderCalls += 1;
      constructorProviderRequest = request;
      return {
        version: "v1",
        proof: {
          version: "v1",
          note_commitment_hex: request.payload.note_commitment_hex,
          proof_hex: canonicalDepositProofHex
        }
      };
    }
  }));
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  client.cosmos.prepareDeposit = async input => ({
    signDoc: { chainId: "clairveil-local-3" },
    material: input.depositMaterial,
    privacyAccount: { shielded_address: "clairs1sender" }
  });

  await client.prepareDeposit({ amount: "1uclair" });
  assert.equal(constructorProviderCalls, 1);
  assert.deepEqual(Reflect.ownKeys(constructorProviderRequest), ["version", "payload"]);
  assert.equal(Object.isFrozen(constructorProviderRequest), true);
  assert.equal(Object.isFrozen(constructorProviderRequest.payload), true);

  client.assertEvmPreparationNetwork = async () => {};
  await assert.rejects(
    () => client.prepareDeposit({
      walletType: "evm",
      evmWallet: { getChainId: async () => "0x539" },
      amount: "1uclair"
    }),
    /deposit proof is required/
  );
  assert.equal(constructorProviderCalls, 1);
  assert.equal(client.depositProofProvider(undefined, "evm"), null);

  const evmProvider = async () => ({ proof: Uint8Array.of(1) });
  assert.equal(client.depositProofProvider(evmProvider, "evm"), evmProvider);
  assert.equal(constructorProviderCalls, 1);
});

function completePrivacyStateAdapter() {
  const empty = async () => ({});
  return {
    fetchPrivacyScan: empty,
    fetchTreeState: empty,
    fetchCommitmentInfo: empty,
    lookupMerklePath: empty,
    fetchAuditConfig: empty,
    fetchDisclosureConfig: empty,
    fetchCircuitConfig: empty,
    fetchReserve: empty,
    fetchAssetByDenom: empty,
    fetchAssetByID: empty,
    fetchCommitmentPathsAtRoot: empty,
    checkNullifiers: async () => ({})
  };
}

test("profiled browser clients retain the caller's explicit batch opt-in", () => {
  const client = browserClient({
    profile: webCosmosProfile(),
    enableExperimentalBatchTransfer: true
  });

  assert.equal(client.cosmos.enableExperimentalBatchTransfer, true);
  assert.equal(client.profile.enableExperimentalBatchTransfer, undefined);
});

test("browser Web config validation resolves one complete active profile and rejects unsafe compatibility state", () => {
  const profile = webCosmosProfile();
  const config = {
    schemaVersion: "clairveil-web-client-config-v1",
    activeChainProfileId: profile.id,
    chainProfiles: [profile],
    serverBacked: true,
    serverFeatures: { batchTransfer: true },
    chainId: profile.chainId,
    rpc: profile.rpc,
    rest: profile.rest,
    proverUrl: profile.proverUrl,
    transport: profile.transport,
    denom: profile.denom,
    displayDenom: profile.displayDenom,
    coinDecimals: profile.coinDecimals,
    accountPrefix: profile.accountPrefix,
    shieldedPrefix: profile.shieldedPrefix,
    keplrChainInfo: profile.keplrChainInfo
  };

  const validated = validateClairveilWebClientConfig(config);
  assert.equal(validated.activeProfile, validated.chainProfiles[0]);
  assert.equal(resolveActiveClairveilWebClientProfile(config).id, profile.id);

  assert.throws(
    () => validateClairveilWebClientConfig({ ...config, chainProfiles: [profile, profile] }),
    /duplicate profile IDs/
  );
  assert.throws(
    () => validateClairveilWebClientConfig({ ...config, rpc: "http://127.0.0.1:9999" }),
    /config\.rpc must match the active chain profile/
  );
  assert.throws(
    () => validateClairveilWebClientConfig({
      schemaVersion: "clairveil-web-client-config-v1",
      activeChainProfileId: "evm",
      chainProfiles: [webEvmProfile({ id: "evm" })],
      keplrChainInfo: profile.keplrChainInfo
    }),
    /config\.keplrChainInfo must match the active chain profile|not permitted for an active EVM profile/
  );
});

test("EVM browser profile may omit Cosmos REST and RPC only with a complete privacy state adapter", () => {
  const profile = webEvmProfile();
  delete profile.rpc;
  delete profile.rest;

  assert.throws(
    () => new ClairveilBrowserClient({ profile }),
    /profile\.rpc must be a string/
  );
  assert.throws(
    () => validateClairveilWebClientConfig({
      schemaVersion: "clairveil-web-client-config-v1",
      activeChainProfileId: profile.id,
      chainProfiles: [profile]
    }),
    /config\.chainProfiles\[0\].*profile\.rpc must be a string/
  );
  const client = new ClairveilBrowserClient({
    profile,
    privacyStateAdapter: completePrivacyStateAdapter()
  });
  assert.equal(client.rpc, "");
  assert.equal(client.rest, "");
  assert.ok(client.privacyStateAdapter);
});

test("waitForEvmTransaction requires RPC identity and privacy-event verification", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  const txHash = `0x${"ab".repeat(32)}`;
  const sender = "0x1111111111111111111111111111111111111111";
  const privacyTransaction = {
    to: "0x0000000000000000000000000000000000000900",
    data: "0x1234",
    value: "0x0",
    chainId: "0x539"
  };
  const rpcTransaction = {
    hash: txHash,
    from: sender,
    to: privacyTransaction.to,
    input: privacyTransaction.data,
    value: privacyTransaction.value,
    chainId: privacyTransaction.chainId
  };
  client.waitForEvmReceipt = async () => ({
    transactionHash: txHash,
    status: "0x01",
    blockNumber: "0xa",
    blockHash: `0x${"12".repeat(32)}`,
    logs: []
  });
  client.evmJsonRpc = async method => method === "eth_chainId" ? "0x539" : rpcTransaction;
  client.evm.verifyTransactionIdentity = () => ({ verified: true, txHash });
  client.evm.verifyPrivacyReceipt = () => ({ verified: true, event: "PrivacyTransfer", operation: "transfer" });

  const result = await client.waitForEvmTransaction(txHash, {
    privacyTransaction,
    sender,
    finalityPolicy: "receipt"
  });

  assert.equal(result.ok, true);
  assert.equal(result.error, "");
  assert.equal(result.tx, rpcTransaction);
  assert.equal(result.evmTransactionVerified, true);
  assert.equal(result.evmPrivacyReceiptVerified, true);
  assert.equal(result.evmFinalityVerified, true);
  assert.equal(result.finality.mode, "receipt");
});

test("waitForEvmTransaction fails closed when no EVM finality policy is configured", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  const txHash = `0x${"ad".repeat(32)}`;
  const sender = "0x1111111111111111111111111111111111111111";
  const privacyTransaction = {
    to: "0x0000000000000000000000000000000000000900",
    data: "0x1234",
    value: "0x0",
    chainId: "0x539"
  };
  client.waitForEvmReceipt = async () => ({
    transactionHash: txHash,
    status: "0x1",
    blockNumber: "0xa",
    blockHash: `0x${"13".repeat(32)}`,
    logs: []
  });
  client.evmJsonRpc = async method => method === "eth_chainId" ? "0x539" : ({
    hash: txHash,
    from: sender,
    to: privacyTransaction.to,
    input: privacyTransaction.data,
    value: privacyTransaction.value,
    chainId: privacyTransaction.chainId
  });
  client.evm.verifyTransactionIdentity = () => ({ verified: true, txHash });
  client.evm.verifyPrivacyReceipt = () => ({
    verified: true,
    event: "PrivacyTransfer",
    operation: "transfer"
  });

  const result = await client.waitForEvmTransaction(txHash, { privacyTransaction, sender });

  assert.equal(result.ok, false);
  assert.equal(result.finality, null);
  assert.equal(result.evmFinalityVerified, false);
  assert.match(result.error, /finality policy is required/);
});

test("waitForEvmTransaction accepts custom calldata only through its adapter receipt verifier", async () => {
  const profile = webEvmProfile();
  const sender = "0x1111111111111111111111111111111111111111";
  const txHash = `0x${"ac".repeat(32)}`;
  const adapter = createEvmContractAdapter({
    contractAddress: profile.evmPrivacyPrecompileAddress,
    encodeTransfer: () => "0xdeadbeef",
    verifyPrivacyReceipt({ receipt, operation }) {
      assert.equal(receipt.logs[0].data, "0xcafe");
      return { verified: true, operation, event: "CustomPrivacyTransfer" };
    }
  });
  const client = browserClient({ profile, evmContractAdapter: adapter });
  const prepared = await client.evm.buildTransferTransaction({
    message: { expiresAtUnix: 4_102_448_400n },
    chainNowUnix: 4_102_444_800
  });
  const rpcTransaction = {
    hash: txHash,
    from: sender,
    to: prepared.transaction.to,
    input: prepared.transaction.data,
    value: prepared.transaction.value,
    chainId: profile.evmChainId
  };
  client.waitForEvmReceipt = async () => ({
    transactionHash: txHash,
    status: "0x1",
    blockNumber: "0xa",
    blockHash: `0x${"14".repeat(32)}`,
    logs: [{ address: prepared.transaction.to, topics: [], data: "0xcafe" }]
  });
  client.evmJsonRpc = async method => method === "eth_chainId"
    ? profile.evmChainId
    : rpcTransaction;

  const result = await client.waitForEvmTransaction(txHash, {
    privacyTransaction: prepared.transaction,
    sender,
    finalityPolicy: "receipt"
  });

  assert.equal(result.ok, true);
  assert.equal(result.transactionVerification.operation, "transfer");
  assert.equal(result.privacyReceipt.event, "CustomPrivacyTransfer");
  assert.equal(result.evmFinalityVerified, true);
  assert.throws(
    () => browserClient({
      profile,
      evmContractAdapter: createEvmContractAdapter({
        contractAddress: "0x0000000000000000000000000000000000000999"
      })
    }),
    /contractAddress conflicts/
  );
});

test("waitForEvmTransaction keeps missing receipt status ambiguous", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  const txHash = `0x${"bc".repeat(32)}`;
  const sender = "0x1111111111111111111111111111111111111111";
  const privacyTransaction = {
    to: "0x0000000000000000000000000000000000000900",
    data: "0x1234",
    value: "0x0",
    chainId: "0x539"
  };
  client.waitForEvmReceipt = async () => ({ transactionHash: txHash, logs: [] });
  client.evmJsonRpc = async method => method === "eth_chainId" ? "0x539" : ({
    hash: txHash,
    from: sender,
    to: privacyTransaction.to,
    input: privacyTransaction.data,
    value: privacyTransaction.value,
    chainId: privacyTransaction.chainId
  });
  client.evm.verifyTransactionIdentity = () => ({ verified: true, txHash });

  const result = await client.waitForEvmTransaction(txHash, { privacyTransaction, sender });

  assert.equal(result.ok, false);
  assert.match(result.error, /explicit successful receipt status/);
  assert.doesNotMatch(result.error, /failed with receipt status/);
  assert.equal(result.evmPrivacyReceiptVerified, false);
  assert.equal(result.evmFinalityVerified, false);
});

test("waitForEvmTransaction rejects receipt-status-only confirmation", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  await assert.rejects(
    () => client.waitForEvmTransaction(`0x${"cd".repeat(32)}`),
    /original SDK-prepared privacyTransaction/
  );
});

test("evmJsonRpc forwards only allowlisted read-only methods", async () => {
  const client = browserClient();
  client.evmRpc = "http://evm.local";
  const originalFetch = globalThis.fetch;
  const methods = [];
  globalThis.fetch = async (_url, options) => {
    methods.push(JSON.parse(options.body).method);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1" }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    assert.equal(await client.evmJsonRpc("eth_blockNumber"), "0x1");
    await assert.rejects(
      () => client.evmJsonRpc("eth_sendRawTransaction", ["0xdeadbeef"]),
      /not permitted for read-only queries/
    );
    assert.deepEqual(methods, ["eth_blockNumber"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("evmJsonRpc rejects a missing EVM RPC endpoint before fetch", async () => {
  const client = browserClient();
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("fetch must not be called");
  };

  try {
    await assert.rejects(
      () => client.evmJsonRpc("eth_blockNumber"),
      /evmRpc is required for EVM JSON-RPC queries/
    );
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("evmJsonRpc rejects HTTP failures and times out while reading the response body", async () => {
  const client = browserClient({ evmRpc: "http://evm.local", queryTimeoutMs: 5 });
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ message: "unavailable" }), {
      status: 503,
      headers: { "content-type": "application/json" }
    });
    await assert.rejects(
      () => client.evmJsonRpc("eth_blockNumber"),
      /EVM RPC eth_blockNumber failed: unavailable/
    );

    globalThis.fetch = async (_url, options) => ({
      ok: true,
      async json() {
        return new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          }, { once: true });
        });
      }
    });
    await assert.rejects(
      () => client.evmJsonRpc("eth_blockNumber"),
      /EVM RPC eth_blockNumber timed out after 5ms/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("browser preparation rejects conflicting operation-evidence aliases", async () => {
  const client = browserClient({ enableExperimentalBatchTransfer: true });
  client.privacyMaterial = () => ({});
  client.proverAdapter = () => ({});

  await assert.rejects(
    () => client.prepareTransfer({
      amount: "1uclair",
      recipient: "clairs1recipient",
      expectedRecipientHash: "recipient-a",
      expected_recipient_hash: "recipient-b",
      expectedAmountHash: "amount-a",
      expected_amount_hash: "amount-a"
    }),
    /expectedRecipientHash aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransferBatch({
      amounts: ["1uclair"],
      recipient: "clairs1recipient",
      expectedRecipientHashes: ["recipient-a"],
      expected_recipient_hashes: ["recipient-b"],
      expectedAmountHashes: ["amount-a"],
      expected_amount_hashes: ["amount-a"]
    }),
    /expectedRecipientHashes aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransferBatch({
      amounts: ["1uclair"],
      recipient: "clairs1recipient",
      reservationManager: {},
      reservation_manager: {},
      onPreparedPayload() {},
      onPreparedProof() {}
    }),
    /reservationManager aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransfer({
      amount: "1uclair",
      recipient: "clairs1recipient",
      expectedRecipientHash: "",
      expectedAmountHash: ""
    }),
    /expectedRecipientHash must not be empty/
  );
});

test("browser transfer preparation rejects conflicting self-view aliases", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({});

  await assert.rejects(
    () => client.prepareTransfer({
      amount: "1uclair",
      recipient: "clairs1recipient",
      disableSelfViewDisclosure: true,
      disable_self_view_disclosure: false
    }),
    /disableSelfViewDisclosure aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransfer({
      amount: "1uclair",
      recipient: "clairs1recipient",
      selfViewDisclosureTargetPubKeyHex: "01",
      self_view_disclosure_target_pubkey: "02"
    }),
    /selfViewDisclosureTargetPubKeyHex aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransfer({
      amount: "1uclair",
      recipient: "clairs1recipient",
      chainNowUnix: 10,
      chain_now_unix: 11
    }),
    /chainNowUnix aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransfer({
      amount: "1uclair",
      recipient: "clairs1recipient",
      expiresAtUnix: 20,
      expires_at_unix: 21,
      chainNowUnix: 10
    }),
    /expiresAtUnix aliases conflict/
  );
});

test("browser batch preparation rejects conflicting snapshot and disclosure aliases", async () => {
  const client = browserClient({ enableExperimentalBatchTransfer: true });

  await assert.rejects(
    () => client.prepareTransferBatch({
      amounts: ["1uclair"],
      recipient: "clairs1recipient",
      rootHex: "11".repeat(32),
      root_hex: "22".repeat(32),
      snapshotHeight: 10,
      snapshot_height: 10
    }),
    /rootHex aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransferBatch({
      amounts: ["1uclair"],
      recipient: "clairs1recipient",
      disableSelfViewDisclosure: true,
      disable_self_view_disclosure: false
    }),
    /disableSelfViewDisclosure aliases conflict/
  );
  await assert.rejects(
    () => client.prepareTransferBatch({
      amounts: ["1uclair"],
      recipient: "clairs1recipient",
      privacyPolicy: "all-private",
      privacy_policy: "amount"
    }),
    /privacyPolicy aliases conflict/
  );
  await assert.rejects(
    () => client.provePreparedBatchTransfer({
      chainNowUnix: 10,
      chain_now_unix: 11
    }),
    /chainNowUnix aliases conflict/
  );
  await assert.rejects(
    () => client.finalizePreparedBatchTransfer({
      pubKeyHex: "02".repeat(33),
      pub_key_hex: "03".repeat(33)
    }),
    /pubKeyHex aliases conflict/
  );
  await assert.rejects(
    () => client.prepareWithdraw({
      amount: "1uclair",
      recipient: "clair1recipient",
      expiresAtUnix: 10,
      expires_at_unix: 11
    }),
    /expiresAtUnix aliases conflict/
  );
  await assert.rejects(
    () => client.prepareWithdraw({
      amount: "1uclair",
      recipient: "clair1recipient",
      chainNowUnix: 10,
      chain_now_unix: 11
    }),
    /chainNowUnix aliases conflict/
  );
  await assert.rejects(
    () => client.prepareRelayWithdraw({
      amount: "1uclair",
      recipient: "clair1recipient",
      expiresAtUnix: 10,
      expires_at_unix: 11,
      chainNowUnix: 9
    }),
    /expiresAtUnix aliases conflict/
  );
  await assert.rejects(
    () => client.prepareRelayWithdraw({
      amount: "1uclair",
      recipient: "clair1recipient",
      chainNowUnix: 10,
      chain_now_unix: 11
    }),
    /chainNowUnix aliases conflict/
  );
});

test("browser batch preparation forwards profile fees to the Cosmos sign-doc path", async () => {
  const client = browserClient({ enableExperimentalBatchTransfer: true });
  client.privacyMaterial = () => ({ shieldedAddress: "clairs1sender" });
  let received = null;
  client.cosmos.prepareTransferBatch = async input => {
    received = input;
    return {
      status: "ready",
      signDoc: {},
      reservation: null,
      prepared: {
        payments: [{ privacyPolicy: "all-private", disclosureMode: "none" }]
      },
      privacyAccount: { shielded_address: "clairs1sender" },
      plan: {}
    };
  };
  const fees = [{ denom: "uclair", amount: "41" }];
  await client.prepareTransferBatch({
    amounts: ["1uclair"],
    recipient: "clairs1recipient",
    proverAdapter: {},
    reservationManager: {},
    onPreparedPayload() {},
    onPreparedProof() {},
    gas_limit: 26000000,
    fee_amount: fees
  });

  assert.equal(received.gasLimit, 26000000);
  assert.equal(received.fee_amount, fees);
});

test("browser Cosmos transfer preserves caller gas and fee aliases at the SDK facade", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({ shieldedAddress: "clairs1sender" });
  let received = null;
  client.cosmos.prepareTransfer = async input => {
    received = input;
    return {
      status: "ready",
      signDoc: {},
      reservation: null,
      privacyAccount: { shielded_address: "clairs1sender" },
      prepared: { planAction: "final_transfer" },
      plan: { status: "final_transfer_ready" },
      payload: {},
      proof: {},
      message: {}
    };
  };

  await client.prepareTransfer({
    amount: "1uclair",
    recipient: "clairs1recipient",
    proverAdapter: {},
    chainNowUnix: 10,
    gas_limit: 8123456,
    fee_amount: [{ denom: "uclair", amount: "47" }]
  });

  assert.equal(received.gasLimit, 8123456);
  assert.deepEqual(received.feeAmount, [{ denom: "uclair", amount: "47" }]);
  assert.equal(received.fee_amount, undefined);
  await assert.rejects(() => client.prepareTransfer({
    amount: "1uclair",
    recipient: "clairs1recipient",
    chainNowUnix: 10,
    gasLimit: 8,
    gas_limit: 9
  }), /gasLimit aliases conflict/);
});

test("browser client delegates signDirectAndBroadcast to the Cosmos client", async () => {
  const client = browserClient();
  const input = { wallet: {}, signDoc: {} };
  client.cosmos.signDirectAndBroadcast = async received => {
    assert.equal(received, input);
    return { ok: true };
  };

  assert.deepEqual(await client.signDirectAndBroadcast(input), { ok: true });
});

test("browser Cosmos deposit preserves exact encrypted output for confirmation", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({ address: "clair1sender", rootSeed: new Uint8Array(32) });
  let received = null;
  client.cosmos.prepareDeposit = async input => {
    received = input;
    return ({
    signDoc: { chainId: "clairveil-local-3" },
    material: {
      note_commitment_hex: "11".repeat(32),
      encrypted_note_hex: "22".repeat(48),
      amount: "1uclair",
    },
    privacyAccount: { shielded_address: "clairs1sender" },
    });
  };

  const prepared = await client.prepareDeposit({
    amount: "1uclair",
    proofHex: "ab",
    gas_limit: 3123456,
    fee_amount: [{ denom: "uclair", amount: "17" }]
  });

  assert.equal(prepared.prepared.noteCommitmentHex, "11".repeat(32));
  assert.equal(prepared.prepared.encryptedNoteHex, "22".repeat(48));
  assert.equal(received.gasLimit, 3123456);
  assert.deepEqual(received.feeAmount, [{ denom: "uclair", amount: "17" }]);
  assert.equal(received.gas_limit, undefined);
  assert.equal(received.fee_amount, undefined);
});

test("browser Cosmos deposit fails gas and protocol preflight before invoking a proof provider", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  let preflightCalls = 0;
  let providerCalls = 0;
  client.cosmos.assertProtocolPreflight = async () => {
    preflightCalls += 1;
    throw new Error("active circuit configuration is unavailable");
  };
  const depositProofProvider = async () => {
    providerCalls += 1;
    throw new Error("proof provider must not be called");
  };

  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uclair",
      gasLimit: 0,
      depositProofProvider
    }),
    /gasLimit must be a positive safe integer/
  );
  assert.equal(preflightCalls, 0);
  assert.equal(providerCalls, 0);

  await assert.rejects(
    () => client.prepareDeposit({ amount: "1uclair", depositProofProvider }),
    /active circuit configuration is unavailable/
  );
  assert.equal(preflightCalls, 1);
  assert.equal(providerCalls, 0);
});

test("browser Cosmos deposit snapshots fee and gas before the async proof boundary", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  client.cosmos.assertProtocolPreflight = async () => ({});
  let preparedInput = null;
  client.cosmos.prepareDeposit = async input => {
    preparedInput = input;
    return {
      signDoc: { chainId: "clairveil-local-3" },
      material: input.depositMaterial,
      privacyAccount: { shielded_address: "clairs1sender" }
    };
  };
  const feeAmount = [{ denom: "uclair", amount: "17" }];
  const input = {
    amount: "1uclair",
    gasLimit: 3123456,
    feeAmount,
    depositProofProvider: async request => {
      input.gasLimit = 9999999;
      feeAmount[0].amount = "999";
      return {
        version: "v1",
        proof: {
          version: "v1",
          note_commitment_hex: request.payload.note_commitment_hex,
          proof_hex: canonicalDepositProofHex
        }
      };
    }
  };

  await client.prepareDeposit(input);

  assert.equal(preparedInput.gasLimit, 3123456);
  assert.deepEqual(preparedInput.feeAmount, [{ denom: "uclair", amount: "17" }]);
  assert.equal(Object.isFrozen(preparedInput.feeAmount), true);
  assert.equal(Object.isFrozen(preparedInput.feeAmount[0]), true);
});

test("browser Cosmos deposit providers receive only the frozen canonical request", async () => {
  const client = allowCosmosProtocolPreflight(browserClient());
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  client.cosmos.prepareDeposit = async input => ({
    signDoc: { chainId: "clairveil-local-3" },
    material: input.depositMaterial,
    privacyAccount: { shielded_address: "clairs1sender" }
  });
  const controller = new AbortController();
  let providerRequest = null;
  let providerOptions = null;

  await client.prepareDeposit({
    amount: "1uclair",
    signal: controller.signal,
    depositProofProvider: async (request, options) => {
      providerRequest = request;
      providerOptions = options;
      return {
        version: "v1",
        proof: {
          version: "v1",
          note_commitment_hex: request.payload.note_commitment_hex,
          proof_hex: canonicalDepositProofHex
        }
      };
    }
  });

  assert.deepEqual(Reflect.ownKeys(providerRequest), ["version", "payload"]);
  assert.equal(Object.isFrozen(providerRequest), true);
  assert.equal(Object.isFrozen(providerRequest.payload), true);
  assert.deepEqual(Reflect.ownKeys(providerOptions), ["signal"]);
  assert.equal(providerOptions.signal, controller.signal);
  for (const key of [
    "request",
    "material",
    "amount",
    "note",
    "noteJson",
    "note_json",
    "noteCommitmentHex",
    "note_commitment_hex",
    "signal"
  ]) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(providerRequest, key),
      false,
      `Cosmos deposit provider request must not expose ${key}`
    );
  }
});

test("browser Cosmos deposit rejects a pre-aborted provider request before disclosure", async () => {
  const client = allowCosmosProtocolPreflight(browserClient());
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  let providerCalls = 0;
  let prepareCalls = 0;
  client.cosmos.prepareDeposit = async () => {
    prepareCalls += 1;
    throw new Error("must not prepare a sign doc");
  };
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uclair",
      signal: controller.signal,
      depositProofProvider: async () => {
        providerCalls += 1;
        throw new Error("must not disclose the deposit request");
      }
    }),
    error => error?.code === "PROVER_CANCELLED" && /cancelled/.test(error.message)
  );
  assert.equal(providerCalls, 0);
  assert.equal(prepareCalls, 0);
});

test("browser Cosmos deposit cancellation stops waiting for an uncooperative provider", async () => {
  const client = allowCosmosProtocolPreflight(browserClient());
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  let prepareCalls = 0;
  client.cosmos.prepareDeposit = async () => {
    prepareCalls += 1;
    throw new Error("must not prepare a sign doc");
  };
  const controller = new AbortController();
  let receivedSignal = null;
  let providerSettled = false;
  let rejectProvider;
  let markProviderStarted;
  const providerStarted = new Promise(resolve => {
    markProviderStarted = resolve;
  });
  const providerResult = new Promise((_resolve, reject) => {
    rejectProvider = reject;
  });
  const pending = client.prepareDeposit({
    amount: "1uclair",
    signal: controller.signal,
    depositProofProvider: async (_request, options) => {
      receivedSignal = options.signal;
      markProviderStarted();
      try {
        return await providerResult;
      } finally {
        providerSettled = true;
      }
    }
  });

  await providerStarted;
  controller.abort();
  await assert.rejects(
    () => pending,
    error => error?.code === "PROVER_CANCELLED" && /cancelled/.test(error.message)
  );
  assert.equal(receivedSignal, controller.signal);
  assert.equal(providerSettled, false);
  assert.equal(prepareCalls, 0);

  rejectProvider(new Error("late private provider failure"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(providerSettled, true);
  assert.equal(prepareCalls, 0);
});

test("browser Cosmos profile uses its exact deposit endpoint override with the canonical v0.4 wire", async () => {
  const client = allowCosmosProtocolPreflight(browserClient({
    profile: webCosmosProfile({ depositProofUrl: "https://deposit.example/prove" }),
    depositProofUrl: "https://ignored.example/prove"
  }));
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  let preparedInput = null;
  client.cosmos.prepareDeposit = async input => {
    preparedInput = input;
    return {
      signDoc: { chainId: "clairveil-local-3" },
      material: {
        note_commitment_hex: "11".repeat(32),
        encrypted_note_hex: "22".repeat(48),
        amount: "1uclair"
      },
      privacyAccount: { shielded_address: "clairs1sender" }
    };
  };
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init.method,
      redirect: init.redirect,
      body: JSON.parse(init.body),
      signal: init.signal
    });
    const request = JSON.parse(init.body);
    return new Response(JSON.stringify({
      version: "v1",
      proof: {
        version: "v1",
        proof_hex: canonicalDepositProofHex,
        note_commitment_hex: request.payload.note_commitment_hex
      }
    }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store"
      }
    });
  };

  try {
    await client.prepareDeposit({ amount: "1uclair" });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(calls.map(({ signal, ...call }) => call), [{
    url: "https://deposit.example/prove",
    method: "POST",
    redirect: "error",
    body: {
      version: "v1",
      payload: {
        version: "v1",
        receiver_spend_pubkey_hex: calls[0].body.payload.receiver_spend_pubkey_hex,
        receiver_view_pubkey_hex: calls[0].body.payload.receiver_view_pubkey_hex,
        amount: "1",
        asset_id_hex: calls[0].body.payload.asset_id_hex,
        randomness_hex: calls[0].body.payload.randomness_hex,
        note_commitment_hex: calls[0].body.payload.note_commitment_hex
      }
    }
  }]);
  assert.equal(calls[0].signal.aborted, false);
  assert.equal(preparedInput.proofHex, canonicalDepositProofHex);
});

test("browser Cosmos profile derives the canonical deposit route from proverUrl", async () => {
  const client = allowCosmosProtocolPreflight(browserClient({
    profile: webCosmosProfile({
      proverUrl: "https://prover.example/base",
      depositProofUrl: undefined
    }),
    proverBearerToken: " deposit-token "
  }));
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  client.cosmos.prepareDeposit = async input => ({
    signDoc: { chainId: "clairveil-local-3" },
    material: {
      note_commitment_hex: input.depositMaterial.note_commitment_hex,
      encrypted_note_hex: input.depositMaterial.encrypted_note_hex,
      amount: input.depositMaterial.amount
    },
    privacyAccount: { shielded_address: "clairs1sender" }
  });
  const originalFetch = globalThis.fetch;
  let call = null;
  globalThis.fetch = async (url, init) => {
    const request = JSON.parse(init.body);
    call = {
      url: String(url),
      authorization: init.headers.get("Authorization"),
      request
    };
    return new Response(JSON.stringify({
      version: "v1",
      proof: {
        version: "v1",
        note_commitment_hex: request.payload.note_commitment_hex,
        proof_hex: canonicalDepositProofHex
      }
    }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store"
      }
    });
  };

  try {
    await client.prepareDeposit({ amount: "1uclair" });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(call.url, "https://prover.example/base/v1/prover/deposit");
  assert.equal(call.authorization, "Bearer deposit-token");
  assert.deepEqual(Object.keys(call.request), ["version", "payload"]);
  assert.deepEqual(Object.keys(call.request.payload), [
    "version",
    "receiver_spend_pubkey_hex",
    "receiver_view_pubkey_hex",
    "amount",
    "asset_id_hex",
    "randomness_hex",
    "note_commitment_hex"
  ]);
});

test("browser Cosmos canonical deposit route uses the deposit-specific timeout", async () => {
  const client = allowCosmosProtocolPreflight(browserClient({
    profile: webCosmosProfile({
      proverUrl: "https://prover.example",
      depositProofUrl: undefined
    }),
    proverTimeoutMs: 80,
    depositProofTimeoutMs: 5
  }));
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  const originalFetch = globalThis.fetch;
  let sawAbort = false;
  globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => {
      sawAbort = true;
      reject(new DOMException("aborted", "AbortError"));
    }, { once: true });
  });

  try {
    await assert.rejects(
      () => client.prepareDeposit({ amount: "1uclair" }),
      /deposit proof request timed out after 5ms/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(sawAbort, true);
});

test("browser Cosmos prefers an injected deposit prover adapter over proverUrl", async () => {
  let adapterCalls = 0;
  let adapterRequest = null;
  let adapterOptions = null;
  const client = allowCosmosProtocolPreflight(browserClient({
    profile: webCosmosProfile({
      proverUrl: "https://unused-prover.example",
      depositProofUrl: undefined
    }),
    proverAdapter: {
      async proveDeposit(request, options) {
        adapterCalls += 1;
        adapterRequest = request;
        adapterOptions = options;
        return {
          version: "v1",
          proof: {
            version: "v1",
            note_commitment_hex: request.payload.note_commitment_hex,
            proof_hex: canonicalDepositProofHex
          }
        };
      }
    }
  }));
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  client.cosmos.prepareDeposit = async input => ({
    signDoc: { chainId: "clairveil-local-3" },
    material: input.depositMaterial,
    privacyAccount: { shielded_address: "clairs1sender" }
  });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("HTTP prover must not be called");
  };
  const controller = new AbortController();

  try {
    await client.prepareDeposit({ amount: "1uclair", signal: controller.signal });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(adapterCalls, 1);
  assert.deepEqual(Reflect.ownKeys(adapterRequest), ["version", "payload"]);
  assert.equal(Object.isFrozen(adapterRequest), true);
  assert.equal(Object.isFrozen(adapterRequest.payload), true);
  assert.deepEqual(Reflect.ownKeys(adapterOptions), ["signal"]);
  assert.equal(adapterOptions.signal, controller.signal);
  assert.equal(fetchCalls, 0);
});

test("browser Cosmos deposit rejects an unvalidated provider proof before sign-doc preparation", async () => {
  const client = allowCosmosProtocolPreflight(browserClient());
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  let prepareCalls = 0;
  client.cosmos.prepareDeposit = async () => {
    prepareCalls += 1;
    throw new Error("must not prepare a sign doc");
  };

  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uclair",
      depositProofProvider: async request => ({
        version: "v1",
        proof: {
          version: "v1",
          note_commitment_hex: request.payload.note_commitment_hex,
          proof_hex: "ab"
        }
      })
    }),
    /deposit proof.*(?:164 bytes|328)/
  );
  assert.equal(prepareCalls, 0);
});

test("browser Cosmos deposit rejects legacy provider response shapes before sign-doc preparation", async () => {
  const legacyResponses = [
    request => ({
      proof_hex: canonicalDepositProofHex,
      note_commitment_hex: request.payload.note_commitment_hex
    }),
    request => ({
      version: "v1",
      proof_hex: canonicalDepositProofHex,
      note_commitment_hex: request.payload.note_commitment_hex
    }),
    request => ({
      proofHex: canonicalDepositProofHex,
      noteCommitmentHex: request.payload.note_commitment_hex
    }),
    () => ({ proof: Uint8Array.from([1, 2, 3, 4]) })
  ];

  for (const responseForRequest of legacyResponses) {
    const client = allowCosmosProtocolPreflight(browserClient());
    client.privacyMaterial = () => ({
      address: "clair1sender",
      rootSeed: new Uint8Array(32)
    });
    let prepareCalls = 0;
    client.cosmos.prepareDeposit = async () => {
      prepareCalls += 1;
      throw new Error("must not prepare a sign doc");
    };

    await assert.rejects(() => client.prepareDeposit({
      amount: "1uclair",
      depositProofProvider: async request => responseForRequest(request)
    }));
    assert.equal(prepareCalls, 0);
  }
});

test("browser Cosmos deposit strictly validates configured prover-adapter responses", async () => {
  const client = allowCosmosProtocolPreflight(browserClient({
    proverAdapter: {
      async proveDeposit(request) {
        return {
          proof_hex: canonicalDepositProofHex,
          note_commitment_hex: request.payload.note_commitment_hex
        };
      }
    }
  }));
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32)
  });
  let prepareCalls = 0;
  client.cosmos.prepareDeposit = async () => {
    prepareCalls += 1;
    throw new Error("must not prepare a sign doc");
  };

  await assert.rejects(() => client.prepareDeposit({ amount: "1uclair" }));
  assert.equal(prepareCalls, 0);
});

test("browser Cosmos deposit validates private material before exposing it to a provider", async () => {
  const client = allowCosmosProtocolPreflight(browserClient());
  const rootSeed = new Uint8Array(32).fill(10);
  const unrelatedRootSeed = new Uint8Array(32).fill(11);
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed
  });
  const unrelatedRecipient = encodeShieldedAddress(
    deriveSpendKeys(unrelatedRootSeed).pubKey,
    deriveViewKeys(unrelatedRootSeed).pubKey,
    { shieldedPrefix: "clairs" }
  );
  const depositMaterial = buildDepositMaterial({
    creator: "clair1sender",
    rootSeed,
    shieldedAddress: unrelatedRecipient,
    shieldedPrefix: "clairs",
    amount: "1uclair"
  });
  let providerCalls = 0;
  let prepareCalls = 0;
  client.cosmos.prepareDeposit = async () => {
    prepareCalls += 1;
    throw new Error("must not prepare a sign doc");
  };

  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uclair",
      depositMaterial,
      depositProofProvider: async () => {
        providerCalls += 1;
        throw new Error("must not expose invalid deposit material");
      }
    }),
    /deposit material note receiver public keys do not match rootSeed/
  );
  assert.equal(providerCalls, 0);
  assert.equal(prepareCalls, 0);
});

test("EVM profile prepare checks the connected wallet network before building an artifact", async () => {
  const client = browserClient({
    profile: webEvmProfile()
  });
  client.evmJsonRpc = async () => "0x539";
  let protocolPreflightCalls = 0;
  client.cosmos.assertProtocolPreflight = async () => {
    protocolPreflightCalls += 1;
    return {};
  };
  let materialBuilt = false;
  client.privacyMaterial = () => {
    materialBuilt = true;
    return {
      address: "clair1sender",
      rootSeed: new Uint8Array(32),
      shieldedAddress: "clairs1sender"
    };
  };

  await assert.rejects(
    () => client.prepareDeposit({
      address: "0x1111111111111111111111111111111111111111",
      pubKeyHex: "02".padEnd(66, "0"),
      signatureBase64: "AQID",
      amount: "1uclair",
      evmWallet: { getChainId: async () => "0x1" }
    }),
    /EVM wallet chain ID 0x1 does not match configured evmChainId 0x539/
  );
  assert.equal(materialBuilt, false);
  assert.equal(protocolPreflightCalls, 0);
});

test("payable EVM deposit profiles require an exact native-denom binding", async () => {
  const profile = webEvmProfile({
    evmDepositMode: "payable-exact-value",
    evmNativeDenom: "uclair"
  });
  const client = browserClient({ profile });
  assert.equal(client.evmDepositMode, "payable-exact-value");
  assert.equal(client.evmNativeDenom, "uclair");

  assert.throws(
    () => browserClient({
      profile: webEvmProfile({
        evmDepositMode: "payable-exact-value",
        evmNativeDenom: undefined
      })
    }),
    /profile\.evmNativeDenom/
  );
  assert.throws(
    () => browserClient({
      profile: webEvmProfile({
        evmDepositMode: "payable-exact-value",
        evmNativeDenom: "uother"
      })
    }),
    /must match profile\.denom/
  );
  assert.throws(
    () => browserClient({
      profile: webEvmProfile({ evmDepositMode: "caller-selected" })
    }),
    /unsupported EVM deposit mode/
  );

  client.evmJsonRpc = async () => "0x539";
  let protocolPreflightCalled = false;
  client.cosmos.assertProtocolPreflight = async () => {
    protocolPreflightCalled = true;
    return {};
  };
  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uother",
      evmWallet: { getChainId: async () => "0x539" },
      depositProofProvider: async () => {
        throw new Error("deposit proof provider must not be called");
      }
    }),
    /does not match native denom/
  );
  assert.equal(protocolPreflightCalled, false);

  let depositProofProviderCalled = false;
  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uclair",
      depositMaterial: { amount: "2uclair" },
      evmWallet: { getChainId: async () => "0x539" },
      depositProofProvider: async () => {
        depositProofProviderCalled = true;
        return {};
      }
    }),
    /deposit material amount mismatch/
  );
  assert.equal(depositProofProviderCalled, false);
  assert.equal(protocolPreflightCalled, false);
});

test("EVM deposit runs the consensus protocol preflight before building a transaction", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  client.evmJsonRpc = async () => "0x539";
  client.cosmos.assertProtocolPreflight = async denom => {
    assert.equal(denom, "uclair");
    throw new Error("active circuit configuration is unavailable");
  };
  let materialBuilt = false;
  client.privacyMaterial = () => {
    materialBuilt = true;
    return {};
  };

  await assert.rejects(
    () => client.prepareDeposit({
      amount: "1uclair",
      evmWallet: { getChainId: async () => "0x539" }
    }),
    /active circuit configuration is unavailable/
  );
  assert.equal(materialBuilt, false);
});

test("EVM prepareDeposit forwards its required proof into the canonical precompile build", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  client.evmJsonRpc = async () => "0x539";
  client.cosmos.assertProtocolPreflight = async () => ({});
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32),
    shieldedAddress: "clairs1sender"
  });
  client.cosmos.buildDepositMaterial = () => ({
    amount: "1uclair",
    shieldedAddress: "clairs1sender",
    note_commitment_hex: "11".repeat(32)
  });
  let captured = null;
  client.evm.buildDepositTransaction = input => {
    captured = input;
    return {
      material: {
        shieldedAddress: "clairs1sender",
        note_commitment_hex: "11".repeat(32),
        encrypted_note_hex: "22".repeat(48),
        amount: "1uclair"
      },
      transaction: { to: webEvmProfile().evmPrivacyPrecompileAddress, data: "0x1234" }
    };
  };

  const prepared = await client.prepareDeposit({
    amount: "1uclair",
    proofHex: "ab",
    evmWallet: { getChainId: async () => "0x539" }
  });

  assert.equal(captured.proof, "ab");
  assert.equal(prepared.transaction.data, "0x1234");
  assert.equal(prepared.prepared.encryptedNoteHex, "22".repeat(48));
});

test("EVM deposit providers may return proof bytes without being treated as a nested response", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  client.evmJsonRpc = async () => "0x539";
  client.cosmos.assertProtocolPreflight = async () => ({});
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32),
    shieldedAddress: "clairs1sender"
  });
  client.cosmos.buildDepositMaterial = () => ({
    amount: "1uclair",
    note: {},
    note_json: "{}",
    note_commitment_hex: "11".repeat(32)
  });
  const proofBytes = Uint8Array.of(1, 2, 3, 4);
  let captured = null;
  client.evm.buildDepositTransaction = input => {
    captured = input;
    return {
      material: {
        shieldedAddress: "clairs1sender",
        note_commitment_hex: "11".repeat(32),
        encrypted_note_hex: "22".repeat(48),
        amount: "1uclair"
      },
      transaction: { to: webEvmProfile().evmPrivacyPrecompileAddress, data: "0x1234" }
    };
  };

  await client.prepareDeposit({
    amount: "1uclair",
    evmWallet: { getChainId: async () => "0x539" },
    depositProofProvider: async request => {
      assert.equal(request.note_json, request.material.note_json);
      assert.equal(request.note_commitment_hex, request.material.note_commitment_hex);
      assert.equal("noteJson" in request, false);
      assert.equal("noteCommitmentHex" in request, false);
      return { proof: proofBytes };
    }
  });

  assert.equal(captured.proof, proofBytes);
});

test("EVM depositProofUrl preserves the legacy flat request and response wire", async () => {
  const client = browserClient({
    profile: webEvmProfile({ depositProofUrl: "https://evm-deposit.example/prove" })
  });
  client.evmJsonRpc = async () => "0x539";
  client.cosmos.assertProtocolPreflight = async () => ({});
  client.privacyMaterial = () => ({
    address: "clair1sender",
    rootSeed: new Uint8Array(32),
    shieldedAddress: "clairs1sender"
  });
  let capturedProof = null;
  client.evm.buildDepositTransaction = input => {
    capturedProof = input.proof;
    return {
      material: {
        shieldedAddress: "clairs1sender",
        note_commitment_hex: input.material.note_commitment_hex,
        encrypted_note_hex: input.material.encrypted_note_hex,
        amount: input.material.amount
      },
      transaction: { to: webEvmProfile().evmPrivacyPrecompileAddress, data: "0x1234" }
    };
  };
  const originalFetch = globalThis.fetch;
  let call = null;
  globalThis.fetch = async (url, init) => {
    const request = JSON.parse(init.body);
    call = { url: String(url), request };
    return new Response(JSON.stringify({
      version: "v1",
      proof_hex: "ab",
      note_commitment_hex: request.note_commitment_hex
    }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    await client.prepareDeposit({
      amount: "1uclair",
      evmWallet: { getChainId: async () => "0x539" }
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(call.url, "https://evm-deposit.example/prove");
  assert.deepEqual(Object.keys(call.request), ["note_json", "note_commitment_hex"]);
  assert.equal(typeof call.request.note_json, "string");
  assert.match(call.request.note_commitment_hex, /^[0-9a-f]{64}$/);
  assert.equal(capturedProof, "ab");
});

test("browser clients distinguish EVM and Cosmos identities on the same custom account prefix", async () => {
  const prefixes = { accountPrefix: "host", shieldedPrefix: "hidden" };
  const signed = signedEvmIdentity(prefixes.accountPrefix);
  const evm = browserClient({ profile: webEvmProfile(prefixes) });
  const cosmos = browserClient({ ...prefixes, transport: "cosmos" });
  const direct = browserClient(prefixes);
  const expected = evm.privacyMaterial(signed).shieldedAddress;
  assert.match(expected, /^hidden1/);
  assert.equal(direct.privacyMaterial(signed).shieldedAddress, expected);
  await assert.rejects(direct.prepareDeposit({ ...signed, amount: "1uclair" }), /EVM privacy contract is not configured/);
  assert.throws(() => direct.derivePrivacyAccount({ ...signed, walletType: "cosmos" }), /EVM account/);
  assert.throws(() => cosmos.derivePrivacyAccount(signed), /EVM account/);
  const pubKeyHex = "02".repeat(33);
  const address = cosmosAddressFromPubKey(pubKeyHex, prefixes.accountPrefix);
  const cosmosSigned = { address, pubKeyHex, signatureBase64: Buffer.alloc(64, 7).toString("base64") };
  assert.match(cosmos.privacyMaterial(cosmosSigned).shieldedAddress, /^hidden1/);
  assert.throws(() => evm.derivePrivacyAccount(cosmosSigned), /20-byte/);
  assert.throws(() => evm.buildRootSigningMessage(address, pubKeyHex), /20-byte/);
});

const { vectors: [evmAccount, otherEvmAccount] } = JSON.parse(
  readFileSync(new URL("./fixtures/evm-derivation-v1.json", import.meta.url))
);
const evmAccountPrefix = fromBech32(evmAccount.address).prefix;

test("EVM wallets use the same canonical address, signature and seed across browser entry points", () => {
  const account = evmAccount;
  const vector = account.modes.find(mode => mode.derivation === "personal-sign-v1");
  const raw = Buffer.from(vector.signatureHex, "hex");
  raw[64] -= 27;
  for (const wallet of ["metamask", "keplr"]) {
    const client = browserClient({ profile: webEvmProfile({ wallet, accountPrefix: evmAccountPrefix }) });
    const identity = client.evmAccountIdentity(account.evmAddress.toUpperCase());
    assert.equal(identity.address, account.address);
    assert.equal(identity.pubKeyHex, vector.pubKeyHex);
    assert.equal(client.buildRootSigningMessage(account.address, account.evmAddress.toUpperCase()), vector.message);
    const input = { ...identity, signatureBase64: raw.toString("base64") };
    const material = client.privacyMaterial(input);
    assert.equal(material.shieldedAddress, vector.shieldedAddress);
    assert.equal(client.derivePrivacyAccount(input).shielded_address, vector.shieldedAddress);
    assert.ok(material.signatureBase64 === Buffer.from(vector.signatureHex, "hex").toString("base64"));
    for (const patch of [{ address: otherEvmAccount.address }, { pubKeyHex: account.compressedPublicKeyHex },
      { address: "clair1wrong" }, { signatureBase64: "AQID" }]) {
      assert.throws(() => client.derivePrivacyAccount({ ...input, ...patch }));
      assert.throws(() => client.privacyMaterial({ ...input, ...patch }));
      assert.throws(() => client.privacyMaterial({ ...input, ...patch }, "evm"));
    }
  }
  const direct = browserClient({
    transport: "evm", accountPrefix: evmAccountPrefix.toUpperCase(), shieldedPrefix: "private",
    evmPrivacyPrecompileAddress: webEvmProfile().evmPrivacyPrecompileAddress
  });
  assert.equal(direct.accountPrefix, evmAccountPrefix);
  assert.equal(direct.shieldedPrefix, "private");
  assert.equal(direct.cosmos.shieldedPrefix, "private");
  const custom = direct.privacyMaterial({
    address: account.address, pubKeyHex: vector.pubKeyHex, signatureBase64: raw.toString("base64")
  });
  assert.match(custom.shieldedAddress, /^private1/);
  assert.ok(custom.rootSeedHex === vector.rootSeedHex);
  assert.throws(() => direct.derivePrivacyAccount({
    address: account.address, pubKeyHex: account.compressedPublicKeyHex, signatureBase64: "AQID"
  }));
});

test("EVM disclosure paths require an EVM identity before invoking the Cosmos decoder", async () => {
  const client = browserClient({ profile: webEvmProfile({ wallet: "keplr", accountPrefix: evmAccountPrefix }) });
  for (const method of ["decodeUserDisclosure", "decodeSelfViewDisclosure", "decodeBatchUserDisclosure", "decodeBatchSelfViewDisclosure"]) {
    client.cosmos[method] = () => assert.fail("invalid EVM identity reached the Cosmos decoder");
    await assert.rejects(client[method]({
      address: evmAccount.address, pub_key_hex: evmAccount.compressedPublicKeyHex, signature_base64: "AQID"
    }), /20-byte/);
  }
});

test("both minimal EVM examples sign the message for the configured account prefix exactly once", async () => {
  const { runMinimalMetaMaskFlow } = await import("../examples/minimal-metamask-flow.js");
  const { runMinimalKeplrEvmFlow } = await import("../examples/minimal-keplr-flow.js");
  const account = evmAccount;
  const vector = account.modes.find(mode => mode.derivation === "personal-sign-v1");
  for (const run of [runMinimalMetaMaskFlow, runMinimalKeplrEvmFlow]) {
    let prompts = 0;
    const provider = { async request({ method, params }) {
      if (method === "eth_chainId") return "0x32f";
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.evmAddress];
      assert.equal(method, "personal_sign");
      assert.deepEqual(params, ["0x" + Buffer.from(vector.message).toString("hex"), account.evmAddress]);
      prompts++;
      throw new Error("user declined");
    } };
    const wallet = run === runMinimalMetaMaskFlow ? { provider } : { keplr: { ethereum: provider } };
    await assert.rejects(run({ ...wallet, accountPrefix: evmAccountPrefix, waitForDeposit: false,
      depositProofProvider: () => assert.fail("unexpected proof"),
      evmPrivacyPrecompileAddress: webEvmProfile().evmPrivacyPrecompileAddress }), /user declined/);
    assert.equal(prompts, 1);
  }
});

test("minimal EVM flows switch to the added network before requesting accounts and signing", async () => {
  const { runMinimalMetaMaskFlow } = await import("../examples/minimal-metamask-flow.js");
  const { runMinimalKeplrEvmFlow } = await import("../examples/minimal-keplr-flow.js");
  for (const run of [runMinimalMetaMaskFlow, runMinimalKeplrEvmFlow]) {
    for (const autoSwitch of [true, false]) {
      let chain = "0x1";
      let added = false;
      let switches = 0;
      const provider = { async request({ method, params }) {
        if (method === "eth_chainId") return chain;
        if (method === "wallet_switchEthereumChain") {
          switches++;
          if (!added) throw Object.assign(new Error("unknown chain"), { code: 4902 });
          chain = params[0].chainId;
          return null;
        }
        if (method === "wallet_addEthereumChain") {
          added = true;
          if (autoSwitch) chain = params[0].chainId;
          return null;
        }
        assert.equal(chain, "0x32f", method);
        if (method === "eth_requestAccounts" || method === "eth_accounts") return ["0x" + "12".repeat(20)];
        assert.equal(method, "personal_sign");
        assert.match(Buffer.from(params[0].slice(2), "hex").toString("utf8"), /\naddress:clair1/);
        throw new Error("user declined");
      } };
      const wallet = run === runMinimalMetaMaskFlow ? { provider } : { keplr: { ethereum: provider } };
      await assert.rejects(run({
        ...wallet, waitForDeposit: false, depositProofProvider: () => assert.fail("unexpected proof"),
        evmPrivacyPrecompileAddress: webEvmProfile().evmPrivacyPrecompileAddress
      }), /user declined/);
      assert.equal(switches, autoSwitch ? 1 : 2);
    }
  }
});

test("a failed switch or network change during account authorization prevents personal_sign", async () => {
  const { runMinimalMetaMaskFlow } = await import("../examples/minimal-metamask-flow.js");
  for (const step of ["wallet_switchEthereumChain", "eth_requestAccounts", "eth_accounts"]) {
    let chain = step === "wallet_switchEthereumChain" ? "0x1" : "0x32f";
    const provider = { async request({ method }) {
      if (method === "eth_chainId") return chain;
      if (method === step) chain = "0x1";
      if (method === "wallet_switchEthereumChain") return null;
      if (method === "eth_requestAccounts" || method === "eth_accounts") return ["0x" + "12".repeat(20)];
      assert.fail("unexpected wallet request " + method);
    } };
    await assert.rejects(runMinimalMetaMaskFlow({
      provider, waitForDeposit: false, depositProofProvider: () => assert.fail("unexpected proof"),
      evmPrivacyPrecompileAddress: webEvmProfile().evmPrivacyPrecompileAddress
    }), /wallet chain ID/);
  }
});

test("a configured EVM client discards the signature when the network changes during approval", async () => {
  const profile = webEvmProfile({ wallet: "keplr", accountPrefix: evmAccountPrefix });
  const client = browserClient({ profile });
  const account = evmAccount;
  let chain = profile.evmChainId;
  const provider = { async request({ method }) {
    if (method === "eth_chainId") return chain;
    if (method === "eth_accounts") return [account.evmAddress];
    assert.equal(method, "personal_sign");
    chain = "0x1";
    return "0x" + account.modes.find(mode => mode.derivation === "personal-sign-v1").signatureHex;
  } };
  await assert.rejects(client.signEvmPrivacyRoot({ provider, account: account.evmAddress }), /wallet chain ID/);
});

test("configured root signing observes wallet events even while a stale network read resolves", async () => {
  const profile = webEvmProfile({ accountPrefix: evmAccountPrefix });
  const client = browserClient({ profile });
  const account = evmAccount;
  for (const event of ["chainChanged", "accountsChanged", "disconnect"]) {
    const provider = new EventEmitter();
    let prompts = 0;
    provider.request = async ({ method }) => {
      if (method === "eth_accounts") return [account.evmAddress];
      if (method === "eth_chainId") {
        if (event === "chainChanged") provider.emit(event, "0x1");
        else if (prompts) provider.emit(event, ["0x" + "12".repeat(20)]);
        return profile.evmChainId;
      }
      assert.equal(method, "personal_sign");
      prompts++;
      return "0x" + account.modes.find(mode => mode.derivation === "personal-sign-v1").signatureHex;
    };
    await assert.rejects(client.signEvmPrivacyRoot({ provider, account: account.evmAddress }), /changed/);
    assert.equal(prompts, event === "chainChanged" ? 0 : 1);
    assert.deepEqual(provider.eventNames(), []);
  }
});

test("Keplr Cosmos adapter rejects EVM addresses before requesting signArbitrary", async () => {
  const { address } = signedEvmIdentity("host");
  const wallet = createKeplrWalletAdapter({
    accountPrefix: "host", chainId: "host-1", keplr: {
      enable: async () => {},
      getKey: async () => ({ bech32Address: address, pubKey: new Uint8Array(33).fill(2) }),
      signArbitrary: () => assert.fail("unexpected signArbitrary request")
    }
  });
  await assert.rejects(derivePrivacyMaterialFromWallet(wallet), /Cosmos.*public key/);
  await assert.rejects(wallet.signPrivacyRoot(new Uint8Array()), /Cosmos.*public key/);
});

test("Keplr Cosmos accounts use signArbitrary even when an EVM provider is present", async () => {
  const pubKey = new Uint8Array(33).fill(2);
  const address = cosmosAddressFromPubKey(Buffer.from(pubKey).toString("hex"), evmAccountPrefix);
  const calls = [];
  const wallet = createKeplrWalletAdapter({
    accountPrefix: evmAccountPrefix, chainId: "cosmos-1", keplr: {
      enable: async () => {},
      getKey: async () => ({ bech32Address: address, pubKey }),
      ethereum: { request: () => assert.fail("unexpected EVM prompt") },
      async signArbitrary(...args) {
        calls.push(args);
        return { signature: Buffer.alloc(64, 7).toString("base64") };
      }
    }
  });
  const material = await derivePrivacyMaterialFromWallet(wallet);
  assert.deepEqual(calls, [["cosmos-1", address, `clairveil-root-v1\naddress:${address}\npubkey:` + "02".repeat(33)]]);
  assert.match(material.shieldedAddress, /^clairs1/);
});

test("browser DApp profiles reject schema-incomplete or transport-incompatible configuration", () => {
  assert.throws(
    () => browserClient({ profile: { ...webEvmProfile(), evmGasLimit: undefined } }),
    /profile\.evmGasLimit/
  );
  assert.throws(
    () => browserClient({ profile: { ...webEvmProfile(), wallet: "unknown" } }),
    /profile\.wallet must be metamask/
  );
  assert.throws(
    () => browserClient({ profile: { ...webCosmosProfile(), unknown: true } }),
    /not supported by the Clairveil Web profile schema/
  );
});

test("browser EVM submission rechecks the profile network and delegates reservation-aware broadcast", async () => {
  const client = browserClient({ profile: webEvmProfile() });
  client.evmJsonRpc = async () => "0x539";
  const transaction = {
    to: "0x0000000000000000000000000000000000000900",
    data: "0x1234",
    gas: "0x5208",
    chainId: "0x539"
  };
  let captured = null;
  client.evm.sendTransaction = async (wallet, submitted, options) => {
    captured = { wallet, submitted, options };
    return `0x${"ab".repeat(32)}`;
  };
  const wallet = {
    getChainId: async () => "0x539",
    sendTransaction: async () => `0x${"cd".repeat(32)}`
  };
  const transactionHash = await client.sendEvmTransaction({ wallet, transaction });

  assert.equal(transactionHash, `0x${"ab".repeat(32)}`);
  assert.equal(captured.wallet, wallet);
  assert.equal(captured.submitted, transaction);
  assert.deepEqual(captured.options, {});

  await client.sendEvmTransaction({
    wallet,
    transaction,
    relayPayload: { payload_hash: "payload" },
    chainNowUnix: 4102444800
  });
  assert.equal(captured.options.expectedChainId, "clairveil-local-3");
  assert.equal(captured.options.accountPrefix, "clair");
  assert.equal(captured.options.expectedEvmChainId, "0x539");
  await assert.rejects(
    () => client.sendEvmTransaction({
      wallet,
      transaction,
      relayPayload: { payload_hash: "payload" },
      chainNowUnix: 4102444800,
      expectedEvmChainId: "0x1"
    }),
    /must match the active profile evmChainId/
  );
});

test("browser Cosmos transfer preserves the prepared effect for DApp confirmation", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({});
  client.proverAdapter = () => ({});
  const payload = { payload_hash: "payload-hash" };
  const proof = { payload_hash: "payload-hash", proof_hex: "proof" };
  const message = { creator: "clair1sender" };
  let received;
  client.cosmos.prepareTransfer = async input => {
    received = input;
    return ({
    status: "ready",
    signDoc: { chainId: "clairveil-local-3" },
    reservation: null,
    prepared: {
      planAction: "final_transfer",
      isFinal: true,
      amount: "1uclair",
      recipient: "clairs1recipient",
    },
    payload,
    proof,
    message,
    plan: { status: "final_transfer_ready" },
    privacyAccount: { shielded_address: "clairs1sender" },
  });
  };

  const prepared = await client.prepareTransfer({
    amount: "1uclair",
    recipient: "clairs1recipient",
    chainNowUnix: 4102444800,
    chain_now_unix: 4102444800,
    expiresAtUnix: 4102448400,
    expires_at_unix: 4102448400
  });

  assert.equal(prepared.prepared.payload, payload);
  assert.equal(prepared.prepared.proof, proof);
  assert.equal(prepared.prepared.message, message);
  assert.equal(received.chainNowUnix, 4102444800);
  assert.equal(received.expiresAtUnix, 4102448400);
});

test("browser disclosure wrappers forward an explicit asset denom", async () => {
  const client = browserClient();
  const received = [];
  client.cosmos.decodeUserDisclosure = async input => received.push(input) && input;
  client.cosmos.decodeSelfViewDisclosure = async input => received.push(input) && input;
  client.cosmos.decodeAuditDisclosure = async input => received.push(input) && input;

  await client.decodeUserDisclosure({ txHash: "user", assetDenom: "uatom" });
  await client.decodeSelfViewDisclosure({ tx_hash: "self", asset_denom: "uatom", disclosureScalar: 3n });
  await client.decodeAuditDisclosure({ txHash: "audit", assetDenom: "uatom", asset_denom: "uatom", disclosurePrivKeyHex: "01".repeat(32) });

  assert.deepEqual(received.map(input => input.assetDenom), ["uatom", undefined, "uatom"]);
  assert.deepEqual(received.map(input => input.asset_denom), [undefined, "uatom", "uatom"]);
});

test("browser disclosure wrappers preserve conflicting denom aliases for transport validation", async () => {
  const client = browserClient();
  client.cosmos.decodeAuditDisclosure = async input => {
    if (input.assetDenom !== input.asset_denom) throw new Error("assetDenom aliases conflict");
    return input;
  };

  await assert.rejects(
    () => client.decodeAuditDisclosure({
      txHash: "audit",
      assetDenom: "uatom",
      asset_denom: "uosmo",
      disclosurePrivKeyHex: "01".repeat(32)
    }),
    /aliases conflict/
  );
});

test("browser batch disclosure, audit-query, and staged-proof wrappers delegate without dropping fields", async () => {
  const client = browserClient({ enableExperimentalBatchTransfer: true });
  const received = [];
  client.cosmos.decodeBatchUserDisclosure = async input => received.push(["user", input]) && input;
  client.cosmos.decodeBatchSelfViewDisclosure = async input => received.push(["self", input]) && input;
  client.cosmos.decodeBatchAuditDisclosure = async input => received.push(["audit", input]) && input;
  client.cosmos.fetchAuditableBatchTransfers = async input => received.push(["query", input]) && input;
  client.cosmos.provePreparedBatchTransfer = async input => received.push(["prove", input]) && input;

  const output = { output_index: 2 };
  await client.decodeBatchUserDisclosure({ output, assetDenom: "uatom", disclosureScalar: 3n });
  await client.decodeBatchSelfViewDisclosure({ output, asset_denom: "uatom", disclosure_scalar: 4n });
  await client.decodeBatchAuditDisclosure({ output, assetDenom: "uatom", disclosureScalar: 5n });
  await client.fetchAuditableBatchTransfers({
    after: { height: 7, globalSequence: 8, outputIndex: 9 }
  });
  const customProver = { proveBatchTransfer: async () => ({}) };
  const signal = new AbortController().signal;
  await client.provePreparedBatchTransfer({
    payload: { creator: "clair1sender" },
    proverAdapter: customProver,
    operationId: "batch-operation-1",
    reservation: { reservation_ids: ["reservation-1"] },
    chainNowUnix: 10,
    signal,
    onPreparedProof() {}
  });

  assert.deepEqual(received.slice(0, 3).map(([, input]) => input.output), [output, output, output]);
  assert.equal(received[0][1].assetDenom, "uatom");
  assert.equal(received[1][1].asset_denom, "uatom");
  assert.equal(received[2][1].disclosureScalar, 5n);
  assert.deepEqual(received[3][1].after, { height: 7, globalSequence: 8, outputIndex: 9 });
  assert.equal(received[4][1].proverAdapter, customProver);
  assert.equal(received[4][1].creator, "clair1sender");
  assert.equal(received[4][1].operationId, "batch-operation-1");
  assert.deepEqual(received[4][1].reservation, { reservation_ids: ["reservation-1"] });
  assert.equal(received[4][1].chainNowUnix, 10);
  assert.equal(received[4][1].signal, signal);
  assert.equal(typeof received[4][1].onPreparedProof, "function");
});

test("browser staged batch finalizer forwards the original recovery context", async () => {
  const client = browserClient({ enableExperimentalBatchTransfer: true });
  let received = null;
  client.cosmos.finalizePreparedBatchTransfer = async input => {
    received = input;
    return { signDoc: {}, reservation: {} };
  };
  const reservationManager = {};
  const reservation = { reservation_ids: ["reservation-1"] };
  const payload = { creator: "clair1sender" };
  const proof = { request_payload_hash: "payload-hash" };

  await client.finalizePreparedBatchTransfer({
    payload,
    proof,
    address: "clair1sender",
    pub_key_hex: "02".repeat(33),
    gas_limit: 123,
    fee_amount: [{ denom: "uclair", amount: "43" }],
    amounts: ["1uclair"],
    recipient: "clairs1recipient",
    operation_id: "batch-operation-1",
    reservation_manager: reservationManager,
    reservation_batch: reservation,
    chain_now_unix: 10
  });

  assert.equal(received.payload, payload);
  assert.equal(received.proof, proof);
  assert.equal(received.signer, "clair1sender");
  assert.equal(received.pubKeyHex, "02".repeat(33));
  assert.equal(received.gasLimit, 123);
  assert.deepEqual(received.fee_amount, [{ denom: "uclair", amount: "43" }]);
  assert.equal(received.userPrivacyPolicy, "all-private");
  assert.equal(received.userDisclosureMode, "none");
  assert.equal(received.operation_id, "batch-operation-1");
  assert.equal(received.reservation_manager, reservationManager);
  assert.equal(received.reservation_batch, reservation);
  assert.equal(received.chainNowUnix, 10);
});

test("browser client uses an injected prover adapter and bearer auth for the HTTP fallback", fixtureTestOptions, async () => {
  const injected = {
    proveTransfer: async () => ({}),
    proveWithdraw: async () => ({}),
    proveBatchTransfer: async () => ({})
  };
  const client = browserClient({
    proverAdapter: injected,
    proverBearerToken: "bearer-test"
  });

  assert.equal(client.proverAdapter(), injected);

  const examples = readFixture("privacy_prover_example_bundle.json");
  const originalFetch = globalThis.fetch;
  let authorization = "";
  globalThis.fetch = async (_url, init) => {
    authorization = init.headers.get("Authorization");
    return new Response(JSON.stringify(examples.transfer.response), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store"
      }
    });
  };

  try {
    const fallback = browserClient({
      proverUrl: "https://prover.example.invalid",
      proverBearerToken: "bearer-test"
    }).proverAdapter();
    assert.equal(typeof fallback.proveTransfer, "function");
    assert.equal(typeof fallback.proveWithdraw, "function");
    assert.equal(typeof fallback.proveBatchTransfer, "function");
    await fallback.proveTransfer(examples.transfer.request);
    assert.equal(authorization, "Bearer bearer-test");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("browser relay execution builder preserves a frozen transaction build error", async () => {
  const client = browserClient({
    evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900"
  });
  client.privacyMaterial = () => ({});
  client.proverAdapter = () => ({});
  const original = Object.freeze(new Error("frozen EVM transaction build failure"));
  client.evm.buildWithdrawTransaction = async () => {
    throw original;
  };
  client.cosmos.prepareRelayWithdraw = async input => input.executionBuilder({
    payload: {},
    proof: {},
    proverPayload: {},
    selectedNote: {},
    plan: {},
    reservation: null
  });

  await assert.rejects(
    () => client.prepareRelayWithdraw({
      walletType: "evm",
      amount: "1uclair",
      recipient: "clair1recipient",
      chainNowUnix: 4102444800
    }),
    error => error === original
  );
});

test("browser relay helpers require and forward chain time", async () => {
  const client = browserClient();
  client.privacyMaterial = () => ({});
  client.proverAdapter = () => ({});

  let preparedInput = null;
  client.cosmos.prepareRelayWithdraw = async input => {
    preparedInput = input;
    return { status: "insufficient_funds", plan: { message: "not ready" } };
  };
  await assert.rejects(
    () => client.prepareRelayWithdraw({
      amount: "1uclair",
      recipient: "clair1recipient",
      nowUnix: 4102444800
    }),
    /chainNowUnix is required/
  );
  assert.equal(preparedInput, null);
  await assert.rejects(
    () => client.prepareRelayWithdraw({
      amount: "1uclair",
      recipient: "clair1recipient",
      chainNowUnix: 4102444800
    }),
    /not ready/
  );
  assert.equal(preparedInput.chainNowUnix, 4102444800);

  client.cosmos.buildRelayWithdrawMessageFromPayload = input => input;
  const messageInput = client.buildRelayWithdrawMessageFromPayload({
    payload: {},
    address: "clair1relayer",
    chain_now_unix: 4102444801
  });
  assert.equal(messageInput.chainNowUnix, 4102444801);

  let signDocInput = null;
  client.cosmos.createRelayWithdrawSignDoc = async input => {
    signDocInput = input;
    return { signDoc: {}, message: {}, payload: input.payload, relayer: input.relayer };
  };
  await client.createRelayWithdrawSignDoc({
    payload: {},
    address: "clair1relayer",
    pubKeyHex: "02".padEnd(66, "0"),
    chainNowUnix: 4102444802
  });
  assert.equal(signDocInput.chainNowUnix, 4102444802);

  assert.throws(
    () => client.buildRelayWithdrawMessageFromPayload({
      payload: {},
      address: "clair1relayer",
      chainNowUnix: 4102444800,
      chain_now_unix: 4102444801
    }),
    /chainNowUnix aliases conflict/
  );
  await assert.rejects(
    () => client.createRelayWithdrawSignDoc({
      payload: {},
      address: "clair1relayer",
      pubKeyHex: "02".padEnd(66, "0"),
      chain_now_unix: 4102444800,
      chainNowUnix: 4102444801
    }),
    /chainNowUnix aliases conflict/
  );
});

test("browser health fails closed when a required chain query fails", async () => {
  const client = browserClient();
  client.fetchJson = async () => ({ result: { node_info: { network: "clairveil-local-3" } } });
  client.cosmos.fetchTreeState = async () => {
    throw new Error("tree endpoint unavailable");
  };
  client.cosmos.queryAuditConfig = async () => ({ audit_key_id: "audit-key-1" });

  await assert.rejects(
    () => client.health(),
    /browser health check failed: tree endpoint unavailable/
  );
});

test("endpoint-less default Cosmos browser health fails closed instead of reporting EVM", async () => {
  const client = new ClairveilBrowserClient({
    chainId: "clairveil-local-3",
    privacyStateAdapter: completePrivacyStateAdapter()
  });
  client.cosmos.fetchTreeState = async () => ({
    root: "00".repeat(32),
    leaf_count: "0",
    depth: 32,
    initialized: true,
    max_leaves: "4294967296",
    remaining_leaves: "4294967296"
  });
  client.cosmos.queryAuditConfig = async () => ({ audit_key_id: "audit-key-1" });

  await assert.rejects(
    () => client.health(),
    /browser health check failed: Cosmos RPC endpoint is required/
  );
});

test("browser health rejects a malformed tree state instead of reporting a healthy result", async () => {
  const client = browserClient();
  client.fetchJson = async () => ({ result: { node_info: { network: "clairveil-local-3" } } });
  client.cosmos.fetchTreeState = async () => ({
    root: "00".repeat(31) + "01",
    leaf_count: "1",
    depth: 32,
    initialized: true,
    max_leaves: "4294967296",
    remaining_leaves: "4294967294"
  });
  client.cosmos.queryAuditConfig = async () => ({ audit_key_id: "audit-key-1" });

  await assert.rejects(
    () => client.health(),
    /browser health check failed: tree state leaf counts are inconsistent/
  );
});

test("browser health permits only an empty uninitialized tree when explicitly requested", async () => {
  const client = browserClient();
  client.fetchJson = async () => ({ result: { node_info: { network: "clairveil-local-3" } } });
  client.cosmos.fetchTreeState = async () => ({
    root: "00".repeat(32),
    leaf_count: "0",
    depth: 32,
    initialized: false,
    max_leaves: "4294967296",
    remaining_leaves: "4294967296"
  });
  client.cosmos.queryAuditConfig = async () => ({ audit_key_id: "audit-key-1" });

  await assert.rejects(
    () => client.health(),
    /browser health check failed: tree state is not initialized/
  );
  const health = await client.health({ allowUninitializedTree: true });
  assert.equal(health.tree.initialized, false);

  client.cosmos.fetchTreeState = async () => ({
    root: "00".repeat(32),
    leaf_count: "1",
    depth: 32,
    initialized: false,
    max_leaves: "4294967296",
    remaining_leaves: "4294967295"
  });
  await assert.rejects(
    () => client.health({ allowUninitializedTree: true }),
    /browser health check failed: an uninitialized tree state must have zero leaves/
  );
});

test("browser EVM prepareTransfer preflights audit and disclosure config before scanning notes", async () => {
  const client = browserClient({
    evmChainId: "0x7a69",
    evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900"
  });
  client.privacyMaterial = () => ({
    rootSeed: new Uint8Array(32),
    address: "clair1sender",
    pubKeyHex: "02".padEnd(66, "0"),
    shieldedAddress: "clairs1sender"
  });
  client.cosmos.assertTransferProtocolConfig = async () => {
    throw new Error("active audit config is invalid");
  };
  client.cosmos.scanNotes = async () => {
    throw new Error("scan must not run before protocol preflight");
  };

  await assert.rejects(
    () => client.prepareTransfer({
      walletType: "evm",
      amount: "1uclair",
      recipient: validClairsRecipient
    }),
    /active audit config is invalid/
  );
});
