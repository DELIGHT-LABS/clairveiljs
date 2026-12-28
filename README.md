# ClairveilJS

ClairveilJS is a JavaScript SDK for using Clairveil privacy features in browser and Node.js environments.

The `v0.6.1` Git source tag supports Core v0.6.1 and includes uint128/fixed-v2 preparation, native witnesses for deposit/transfer/withdraw, V2 HTTP proving and pinned local verification, direct Maroo V2 ABI encoding, reserve accounting and V2 scan/cache APIs. See [V2 proving and local verification](./docs/api-mapping.md#v2-proving-and-local-verification) for the host-owned browser/native installation and ordinary-wallet handoff contracts. Native witness/proof tests do not imply live chain submission.

For the v0.6.1 candidate, DApps use `clairveiljs/dapp` with explicit `protocol: "audit-field-v2"`; see `examples/custody-v2-flow.js`. Trusted wallets use `clairveiljs/wallet-kernel-v2` (`prepareAuditTransactionV2`), the V2 transaction builders, and `clairveiljs/disclosure-v2` for user/self-view typed disclosure. Existing root/Cosmos/browser-wallet preparation APIs remain V1 compatibility surfaces, not automatic V2 selectors. The candidate is consumed by its exact source/package integrity; registry `0.3.1` does not contain these unreleased additions.

Build native helpers with `npm run build:audit-native -- CORE_GIT_DIRECTORY NEW_BINARY witness` (or `verify`). The builder extracts the pinned v0.6.1 commit and validates its annotated tag/protobuf source even when that repository's working branch is older. It refuses existing output paths. `npm run verify:release:audit -- CORE_GIT_DIRECTORY VERIFIED_PROOF_CACHE` is a mandatory release-integration gate: native known-answer tests, four-circuit fixture/local verification and six full native witness/proof/encoding paths must run. Missing inputs fail; no ordinary-wallet or live-chain claim follows from this gate.

Korean documentation: [README.ko.md](./README.ko.md)

Design and operations documents: [System architecture](./docs/architecture.md), [API mapping](./docs/api-mapping.md), [Note reservation lifecycle](./docs/reservation-state-machine.md), [Storage and persistence](./docs/storage-and-persistence.md), [Configuration](./docs/configuration.md), [Errors and recovery](./docs/errors-and-recovery.md)

It uses CosmJS as the transport/signing foundation and provides Clairveil-specific privacy primitives and DApp-friendly APIs:

- Telescope-generated `MsgDeposit`, `MsgTransfer`, `MsgBatchTransfer`, `MsgWithdraw`, and privacy query protobuf bindings
- Clairveil transaction type URLs
- Clairveil registry creation for CosmJS `Registry`
- root signing message helpers
- browser-friendly crypto primitives through `@noble/hashes` and `@noble/ciphers`
- Clairveil root seed, spend/view/disclosure key derivation
- Clairveil shielded address encode/decode
- Clairveil BN254 twisted Edwards point compression
- Clairveil disclosure ECIES decrypt
- Clairveil note creation, commitment/nullifier calculation, and note encryption
- Clairveil transfer disclosure MiMC digest verification
- signer address/pubkey checks
- privacy events, auditable transfer, and reserve accounting queries
- balance queries
- wallet adapters for Keplr or custom signers
- CosmJS OfflineSigner adapter when a separate privacy-root signer is supplied
- note-store adapters for memory-backed scans and explicitly opted-in plaintext localStorage demos/tests
- planner results for transfer and withdraw UX states
- stable `ClairveilError` codes for planner, prover, and operation-evidence failures
- prepared transfer payload building
- experimental, feature-gated One-Proof BatchTransfer V1 preparation (`MsgBatchTransfer`, 1–16 inputs, 1–32 outputs)
- prepared withdraw and relay withdraw prover/final payload building
- HTTP prover adapter for Cosmos `/v1/prover/deposit`, `/v1/prover/transfer`, `/v1/prover/withdraw`, and `/v1/proofs/batch-transfer`
- async job prover adapter for remote queue/poll prover deployments
- direct sign-doc construction for Keplr `signDirect`
- signed tx assembly and broadcast
- Clairveil-compatible `IPrivacy` EVM precompile calldata/transaction adapter for EIP-1193 wallets
- runtime shape assertions and TypeScript declarations

## Entrypoints

Use the shared privacy core from `clairveiljs/core`, Cosmos transport from `clairveiljs/cosmos` or `clairveiljs/cosmos-client`, EVM transport from `clairveiljs/evm`, transport-neutral state adapters from `clairveiljs/privacy-state`, EVM finality policies from `clairveiljs/evm-finality`, and wallet note reservation helpers from `clairveiljs/reservation`.

```js
import { deriveShieldedAddress } from "clairveiljs/core";
import { createClairveilClient } from "clairveiljs/cosmos";
import { createClairveilEvmClient } from "clairveiljs/evm";
import { createPrivacyStateAdapter } from "clairveiljs/privacy-state";
import { createEvmFinalityPolicy } from "clairveiljs/evm-finality";
import { createNoteReservationManager } from "clairveiljs/reservation";
```

The unreleased CC-002 preview adds `clairveiljs/wallet-api`, `clairveiljs/custody-provider` and `clairveiljs/dapp` for the public contract/client, `clairveiljs/wallet-kernel` for independent RootSeed workflows, and `clairveiljs/chain-wallet` for ordinary wallets. `clairveiljs/legacy-browser` explicitly preserves the old page-secret client. These exports are not published under `0.3.1`; the [API mapping](./docs/api-mapping.md#custody-sdk-surfaces-cc-002) defines required host hooks and qualification limits.

## Install

The `v0.6.1` source tag is available from this repository; it has not been published to npm. The registry command below selects the older package and does not include the V2 additions.

```bash
npm install clairveiljs@0.3.1
```

The root `clairveiljs` entrypoint remains backward-compatible with the current Cosmos-oriented client surface.

The EVM entrypoint supports Clairveil-compatible EVM chains: the chain must expose the Clairveil `IPrivacy` precompile ABI. Its address must come from the target chain configuration; ClairveilJS deliberately has no chain-specific default address. The calldata ABI is expected to match Clairveil's EVM privacy precompile contract.

For EVM chains, ClairveilJS calls the chain-provided privacy precompile. The DApp/SDK must use the privacy precompile ABI and fixed precompile address published by the target chain. The ABI may be generated by the chain's contracts package, for example through a Hardhat compile, wagmi generate, and tsdown build pipeline.

## Clairveil Compatibility

| ClairveilJS | Verified Core contract sources | Public Cosmos support | Downstream EVM deposit |
| --- | --- | --- | --- |
| `0.3.1` | lifecycle/wallet `commit_snapshot` (`0ff9283`) plus prover API release tag `v0.4.0` (`ca85b02`) | unchanged protobuf wire plus canonical `/v1/prover/deposit` | unchanged opt-in `payable-exact-value` |

`clairveiljs@0.3.1` keeps the pinned SDK lifecycle handoff and additionally
implements the Cosmos-facing deposit prover contract published by Core v0.4.0.
This is not a claim of unrestricted compatibility with later Core changes. See
[Handoff Conformance](#handoff-conformance) for both exact source identities.

Reservation behavior follows the v0.3.1 transition table:
`releaseReservedOrProving(...)` releases only `Reserved`, while uncertain work
after proving begins is quarantined in `ManualReview`. See the
[state machine](./docs/reservation-state-machine.md) and
[recovery guide](./docs/errors-and-recovery.md) for the evidence rules.

Clairveil `v0.3.1` is `PUBLICATION_READY_EXPERIMENTAL`, not
`PRODUCTION_RELEASE_READY`. Formal trusted setup, an external security/circuit
audit, signed production artifacts, and downstream chain/product validation
remain separate production gates. Production-hardening guidance in this README
does not close those gates.

The Clairveil v0.3.1 release handoff records that the external ClairveilJS package
was legacy at the time of that handoff. This package is the downstream port of the
frozen `privacy-note-v1` / `privacy-fixed-v1` contract completed after that
snapshot and verified against the exact source and fixtures above. It does not
restore legacy decoding or compatibility fallbacks.

The pinned protocol baseline is:

- active circuit set `privacy-note-v1`, in required order `deposit`, `spend`, `joinsplit`, `batch-joinsplit-16x32-v1`;
- canonical `privacy-fixed-v1` encoding: 350-byte note plaintext, 392-byte disclosure plaintext, and a 20-byte typed-envelope header; raw ciphertext, legacy JSON, wrong kinds, non-zero reserved bytes, and trailing bytes are rejected;
- transfer prepared payload `v5` with proof/request/response `v2`, withdraw prover/final payload and proof/request/response `v2`, and relay handoff/schema `v2`;
- authoritative `AssetRegistryV1` denom/asset-ID mapping, mandatory audit disclosure, and exactly two 2-byte transfer view tags; the safe scan default still attempts full decryption on a tag mismatch.

See the [API mapping](./docs/api-mapping.md#clairveil-v031-fixed-contract)
for the exact public-input order and Batch schema digest.

The selected Core `0ff9283` commit snapshot contains `Keeper.DepositWithFunder` as a trusted in-process Go
integration surface. It does not add a protobuf, gRPC, CLI, or client `funder`
field. ClairveilJS therefore keeps the Cosmos message surface unchanged and
supports the new flow through a target chain's payable privacy precompile. Its
deposit ABI is exactly `deposit((bytes,bytes,bytes))`: the amount is not a
tuple field and the native minimal-unit `msg.value` is the only amount source.
The SDK ships the canonical Clairveil EVM ABI surface, including direct and
authorized transfer/withdraw, multi-proof batch, and Clairveil v0.3.1
single-proof batch methods.

## Source Layout

Source and TypeScript declarations live in `src/`. The root `src/index.js` is a thin public barrel; implementation code is grouped by architectural layer:

```text
src/
  core/       crypto, note, disclosure, schemas, errors
  privacy/    scan, planner, payload, note-store, prover adapters
  transport/  Cosmos/CosmJS client and EVM precompile client
  browser/    browser public client and wallet/DApp client
  wallet/     wallet adapter helpers
  generated/  Telescope protobuf bindings
```

Public consumers should import through the package export map (`clairveiljs`, `clairveiljs/core`, `clairveiljs/cosmos`, `clairveiljs/cosmos-client`, `clairveiljs/evm`, `clairveiljs/browser-dapp`, `clairveiljs/reservation`, `clairveiljs/generated/...`) instead of reaching into files directly. The export map preserves semantic entrypoints even when an entrypoint shares an internal implementation; for example, `clairveiljs/browser-dapp` points at the browser wallet client surface.

Minimal SDK usage examples live in [`examples/`](https://github.com/DELIGHT-LABS/clairveiljs/tree/main/examples). Start with [`examples/minimal-keplr-flow.js`](https://github.com/DELIGHT-LABS/clairveiljs/blob/main/examples/minimal-keplr-flow.js) for Keplr/Cosmos and [`examples/minimal-metamask-flow.js`](https://github.com/DELIGHT-LABS/clairveiljs/blob/main/examples/minimal-metamask-flow.js) for MetaMask/EVM. Both examples derive wallet privacy material, prepare a deposit, scan notes, prepare a transfer, and broadcast through the SDK surface. Keplr/Cosmos uses the canonical deposit route on `proverUrl` by default; `depositProofProvider` is an optional local/WASM override.

### Maroo shielded addresses

In a trusted wallet runtime, pass the EIP-1193 provider selected by the user. Use the MetaMask provider selected via EIP-6963 or `window.keplr.ethereum`. Keep the root signature and private material inside the wallet. A custody DApp requests the public address from custody.

```js
import { deriveMarooPrivacyMaterial } from "clairveiljs/evm";

const { shieldedAddress } = await deriveMarooPrivacyMaterial({ provider });
```

Pass `account` to pin an already connected EOA. The helper checks the selected account before and after approval. It signs the UTF-8 text `clairveil-root-v1\naddress:<address>\npubkey:<pubKeyHex>` with LF separators and no trailing newline. Both fields encode the same 20 bytes, as `maroo` Bech32 and lowercase hex without `0x`. It verifies the signer and uses the 65-byte `r || s || v` signature with `v = 27/28` for the root seed. The EVM examples `runMinimalMetaMaskFlow` and `runMinimalKeplrEvmFlow` default to `maroo` / `clairs`.

Maroo EVM uses `personal-sign-v1`. A wallet may return `v = 0/1` or `27/28`. Both inputs yield the same normalized signature. Compare the result with `marood tx privacy show-address --privacy-derivation personal-sign-v1` using the same EOA and deterministic signature. The [shared vectors](./fixtures/maroo-derivation-v1.json) cover both recovery bits. Use a separate note store per shielded address. For both wallets, pass the result of `await client.signEvmPrivacyRoot({ provider, account })` directly to `client.derivePrivacyAccount(signed)`. It includes `walletType: "evm"` even without a profile. On every EVM chain, direct derivation checks the 20-byte account against the Bech32 address and verifies and normalizes the signature. Maroo rejects Cosmos public keys and requires `personal_sign`. Keplr uses `signArbitrary` on other Cosmos chains.

## Experimental One-Proof BatchTransfer V1

This surface is experimental and disabled by default. Enable it only after the downstream application has independently passed the required Go-fixture conformance suite and the five-shape localnet matrix:

```js
const clairveil = createClairveilClient({
  rpc,
  rest,
  chainId,
  enableExperimentalBatchTransfer: true
});
```

`prepareTransferBatch(...)` implements the frozen One-Proof `BatchTransfer` V1 contract published with Clairveil v0.3.1. It plans and atomically reserves 1–16 inputs, builds 1–32 ordered payment/change/padding outputs, calls one explicitly selected `proverAdapter.proveBatchTransfer(payload)` exactly once, and never expands the payments into multiple `MsgTransfer` proofs or performs automatic prover failover. Cosmos profiles return one `MsgBatchTransfer` sign-doc; EVM profiles return the equivalent `singleProofBatchTransfer` transaction with the same proof, operation evidence, reservation transition, and transaction-binding hash.

For an EVM profile, submit that transaction through
`sendEvmTransaction({ wallet, transaction, reservationManager, reservation })`
and confirm it with `waitForEvmTransaction(txHash, { privacyTransaction:
transaction, sender })` after configuring an explicit `evmFinalityPolicy`.
The expected `PrivacySingleProofBatchTransfer` event
is bound to the exact prepared calldata; receipt status alone is not success
evidence. To use an EVM executor rail, pass an `authorization` envelope. A
pre-signed envelope is used directly, or pass `authorizationSigner` with
`signTypedData(...)` and the browser flow signs the exact EIP-712
`singleProofBatchTransfer` request before it advances any reservation to
`ProofReady`. The lower-level EVM transport also exposes the canonical
`batchTransfer`, `batchTransferWithAuthorization`, and both single-proof batch
calldata builders for application-controlled execution.

The ordinary `prepareTransfer(...)` API remains the supported native 2×2 `MsgTransfer` path; native 2×2 is not deprecated. Its two input witnesses are fetched together from one verified exact-root `commitment_paths_at_root` snapshot. Clairveil's older multi-message `transfer-batch` orchestration remains a separate protocol meaning and is not aliased to `prepareTransferBatch(...)`.

Merkle witness (`merkle_path`) and exact-snapshot (`commitment_paths_at_root`) requests stay pinned to the configured REST endpoint by default. Set `merklePathFailover: true` only when cross-endpoint disclosure of the commitments being spent is acceptable.

Use `payments` for multiple recipients and per-output disclosure. `outputMode: "compact"` emits payments plus optional change; `outputMode: "exact32"` appends explicit zero-value padding after payment/change outputs.

Normal preparation lets the shared planner choose an available 1–16 input
set. Advanced recovery and release-conformance flows may instead provide
`inputCommitmentHexes`; every listed commitment must resolve to an available,
verified-unspent typed-scan note, and the SDK consumes the complete list in the
given order under the same atomic reservation.

```js
const prepared = await clairveil.prepareTransferBatch({
  material,
  payments: [
    {
      itemId: "invoice-1",
      amount: "5uclair",
      recipient: recipientA,
      userPrivacyPolicy: "all-private",
      userDisclosureMode: "none"
    },
    {
      itemId: "invoice-2",
      amount: "7uclair",
      recipient: recipientB,
      userPrivacyPolicy: "amount",
      userDisclosureMode: "recipient-encrypted",
      userDisclosureTargetPubKeyHex: recipientDisclosurePubKeyHex
    }
  ],
  outputMode: "exact32",
  proverAdapter,
  reservationManager,
  chainNowUnix: latestChainBlockTimeUnix,
  expiresAtUnix: latestChainBlockTimeUnix + 1800,
  async onPreparedPayload(payload) {
    await privateStore.write("batch-payload", payload, { mode: 0o600 });
  },
  async onPreparedProof(proof) {
    await privateStore.write("batch-proof", proof, { mode: 0o600 });
  }
});

// Exactly one proof and one MsgBatchTransfer.
console.log(prepared.prepared.inputCount, prepared.prepared.outputCount);
console.log(prepared.operationEvidence.expected_outputs);
```

Every executable batch requires `reservationManager`, `onPreparedPayload`, and
`onPreparedProof`. Encrypt these private checkpoints; local files must use mode
`0600`. Once checkpointing starts, a preparation failure quarantines the whole
reservation set in `ManualReview`.

After restart, `provePreparedBatchTransfer(...)` restores only the proof stage;
its result is not broadcast authority. Call `finalizePreparedBatchTransfer(...)`
with the original operation inputs and checkpoints. The finalizer re-reads the
authoritative reservations, verifies their operation, lease, and nullifier set,
then advances the exact set to `ProofReady`.

For signed retries, query the stored transaction and every input nullifier, and
retransmit only the checkpointed TxRaw bytes. A `ProofReady` retry also requires
the artifact's current lease. See the [recovery guide](./docs/errors-and-recovery.md)
for the full retry and expired-lease procedure.

Batch preparation requires unified `privacy-scan-v2`; it fails closed rather than falling back to ciphertext-free legacy events. The SDK validates one same-root Merkle snapshot, rechecks the active circuit, authoritative asset mapping, audit identity, and disclosure capabilities when proving or recovering the proof stage, checks all input nullifiers before and after proving, and verifies proof version/request hash/circuit identity. The uninterrupted `prepareTransferBatch(...)` flow then atomically advances reservations to `ProofReady`; proof-stage recovery deliberately returns `reservationFinalizationRequired: true` until the caller completes the restored operation workflow. `operationEvidence` records output index, commitment, recipient hash, amount/asset, and user/audit/self-view disclosure digests per payment. Use `fetchAuditableBatchTransfers(...)` plus `decodeBatchUserDisclosure(...)`, `decodeBatchSelfViewDisclosure(...)`, and `decodeBatchAuditDisclosure(...)` for typed output reconciliation; retain one `createPrivacyScanValidationStateV2()` object across consecutive audit-query cursor pages.

Current boundary:

- This package does not modify the chain module or generated Go code.
- Cosmos message/query bindings are generated from `proto/` with Telescope. Run `npm run codegen:proto` after updating Clairveil proto definitions; the script also reapplies the browser-safe pagination helper patch to both `codegen/generated/helpers.ts` and `src/generated/helpers.js`. `npm run check` verifies that the patch is still applied.
- ZK proof generation is not embedded in JS. Use the prover adapter against a browser, local, or remote prover.
- User disclosure decoding is handled in JS.
- Auditor disclosure decoding is handled in JS with a request-level disclosure private scalar supplied by a trusted admin/backend/local auditor runtime.
- Cosmos transport uses CosmJS/Keplr-style signing. EVM transport uses the Clairveil-compatible `IPrivacy` precompile calldata contract.
- Relay withdraw is supported as a two-party handoff. The wallet/DApp prepares the final withdraw payload with one API. Cosmos relayers validate that payload before signing `MsgWithdraw` as the relayer creator; EVM relayers rebuild or byte-for-byte validate the returned `IPrivacy.withdraw` transaction before submitting it from their own EVM account.
- The SDK files are ESM and avoid direct `node:crypto` imports. Browser bundlers still need to provide normal web APIs such as `fetch`, `TextEncoder`, `TextDecoder`, and `crypto.getRandomValues`.
- The default prefixes are the Clairveil reference prefixes (`clair` accounts and `clairs` shielded addresses), but account and shielded prefixes are runtime configuration. Use `accountPrefix`/`shieldedPrefix` when targeting a downstream Cosmos chain that embeds the Clairveil privacy module.

For audit disclosure key generation in JS, see the repository example at [examples/audit-disclosure-keys](https://github.com/DELIGHT-LABS/clairveil/tree/main/examples/audit-disclosure-keys). It derives deterministic, random, and privacy-root-signer-based audit disclosure keypairs and prints the genesis-compatible `audit_master_pubkey` encoding.

## Handoff Conformance

ClairveilJS includes the exact Clairveil core contract snapshot at commit
`0ff92839872de26b787a60d8e4d5822cc459855b`, including the v3-only note-reservation
fixture and wallet-contract JSON Schema. This is a commit snapshot for the
ClairveilJS `0.3.1` package, not a claim that it is the immutable Clairveil core
`v0.3.1` release tag. The npm package ships this snapshot, so runtime consumers
of the conformance helper do not need a Clairveil source checkout. The release
identity gate does require a checkout containing the pinned commit object. The
SDK also ships a separate, provenance-preserving prover overlay copied from the
annotated Core `v0.4.0` tag at commit
`ca85b02708fdd75259d4d2ee2d671c21198cec69`. It contains only the canonical
prover HTTP/deposit fixtures and their dedicated JSON Schema; it does not replace
or downgrade the v3 lifecycle snapshot. The default fixture directories are:

```bash
fixtures/clairveil-v0.3.1/x/privacy/client/sdk/conformance/testdata
fixtures/clairveil-v0.4.0-prover/x/privacy/client/sdk/conformance/testdata
```

For local development, run:

```bash
npm run test:conformance
```

For maintainer experiments only, the fixture directory can be overridden
explicitly:

```bash
CLAIRVEIL_CONFORMANCE_FIXTURE_DIR=/path/to/testdata npm run test:conformance
CLAIRVEIL_PROVER_CONFORMANCE_FIXTURE_DIR=/path/to/prover/testdata npm run test:conformance
```

For release handoff or CI, use the strict command. It uses only the bundled
fixtures and sets `CLAIRVEIL_CONFORMANCE_REQUIRED=1`, so missing fixtures fail
the job instead of producing an all-skip success:

```bash
npm run test:conformance:required
```

`npm run verify:clairveil-source` is retained as the release-script name for
compatibility. It validates the pinned metadata and local SHA-256 manifest, then
compares four protobufs, twelve fixtures, and one wallet JSON Schema byte-for-byte
with the lifecycle snapshot. It separately compares two prover fixtures and the
prover HTTP JSON Schema with the exact annotated Core `v0.4.0` tag. Set
`CLAIRVEIL_SOURCE_DIR` to a Clairveil checkout containing both source identities;
otherwise the command uses sibling `../clairveil` and fails closed when either
identity is unavailable.

The canonical EVM `IPrivacy` interface is an SDK-owned contract, independent of
any downstream EVM implementation. Run `npm run verify:evm-contract` to validate
the bundled contract version and ABI digest, recompute every function selector
and event signature, enforce mutability, and require the SDK adapter to match the
contract exactly. No downstream source checkout is required by this gate;
implementation behavior is covered separately by the EVM integration tests.

The reservation conformance test replays the fixture's allowed and rejected
transitions through the generic `canTransitionReservation(...)` table. Store
release helpers enforce the same rejection of `Proving -> Released`.

`prepublishOnly` runs `verify:release:integration`: package checks, required
conformance fixtures, the required Cosmos localnet and testnet full-flow pinned
five-shape one-proof matrices, and the downstream EVM full-flow evidence gate. Missing
owner/relayer wallet, local/testnet node, prover, or EVM driver
configuration fails instead of skipping.

These tests verify root seed/key/address derivation, note primitives and disclosure-blinding rules, browser signer adapter behavior, note scan results, prepared transfer and one-proof batch payload/prover contracts, withdraw payload hashes, disclosure decoding, and relay withdraw message handoff behavior against the Go-generated fixtures.

Downstream packages can reuse the same fixture loading policy:

```js
import { runClairveilConformanceFixtures } from "clairveiljs/conformance";

const result = await runClairveilConformanceFixtures({
  fixtureNames: ["privacy_wallet_golden_vectors.json"]
});

if (!result.skipped) {
  console.log(result.fixtures["privacy_wallet_golden_vectors.json"].schema_version);
}
```

## Cosmos Node E2E and Release Gate

Local-node E2E remains opt-in for ordinary development, but it is mandatory for `npm publish`. The release environment must provide a Clairveil node, one explicitly selected prover with the canonical deposit route, owner and separate relayer wallet credentials, and an audit-disclosure private scalar. A deposit-proof module is an optional local override.

Current local e2e scope is deposit, typed wallet note scan, shielded transfer, validated typed-scan public/self-view/recipient/audit disclosure decode, direct withdraw, a separately signed relayed withdraw with reservation reconciliation, and an opt-in one-proof payroll batch with its reservation lifecycle.

Run the optional smoke/e2e command with a local Clairveil node:

```bash
CLAIRVEIL_E2E_LOCAL=1 npm run test:e2e:local
```

By default this runs the Clairveil v0.3.1 query preflight: circuit identity,
bidirectional asset registry, tree state, typed `privacy_scan`, nullifier batch
status, audit/disclosure configuration, and reserve invariant. The command is
skipped unless `CLAIRVEIL_E2E_LOCAL=1` is set, so normal package tests do not
require a node.

To run the tx flow, explicitly opt in:

```bash
CLAIRVEIL_E2E_LOCAL=1 \
CLAIRVEIL_E2E_FULL_FLOW=1 \
CLAIRVEIL_E2E_WALLET_MODULE=/absolute/path/to/wallet-adapter.mjs \
CLAIRVEIL_E2E_RELAYER_WALLET_MODULE=/absolute/path/to/relayer-wallet-adapter.mjs \
CLAIRVEIL_E2E_AUDIT_DISCLOSURE_PRIVKEY_HEX=<auditor-private-scalar-hex> \
npm run test:e2e:local
```

The full flow performs:

- deposit
- typed wallet note scan
- transfer to a shielded recipient
- public, self-view, recipient-encrypted, and audit disclosure decode from validated typed scan output
- direct withdraw
- separately signed relayed withdraw and reservation/nullifier reconciliation

To run the actual one-proof batch contract as well, opt in separately. It creates a deposit input, obtains a verified same-root Merkle snapshot, reserves/claims the input, prepares and proves one `MsgBatchTransfer`, records the broadcast attempt, and reconciles typed `privacy_scan` output plus nullifier evidence into `ConfirmedSpent`.

```bash
CLAIRVEIL_E2E_LOCAL=1 \
CLAIRVEIL_E2E_FULL_FLOW=1 \
CLAIRVEIL_E2E_ONE_PROOF_BATCH=1 \
CLAIRVEIL_E2E_WALLET_MODULE=/absolute/path/to/wallet-adapter.mjs \
CLAIRVEIL_E2E_RELAYER_WALLET_MODULE=/absolute/path/to/relayer-wallet-adapter.mjs \
CLAIRVEIL_E2E_AUDIT_DISCLOSURE_PRIVKEY_HEX=<auditor-private-scalar-hex> \
npm run test:e2e:local
```

`CLAIRVEIL_E2E_AUDIT_DISCLOSURE_PRIVKEY_HEX` is mandatory when `CLAIRVEIL_E2E_REQUIRED=1`; the key must match the chain's configured audit public key. Batch input/payment amounts, output roles, disclosure modes, and self-view settings are loaded directly from the bundled Clairveil `0ff9283` `privacy_batch_transfer_v1_contract.json` and cannot be overridden. The recipient is intentionally the E2E wallet so the test can independently decrypt and validate typed output evidence. The batch matrix decodes and verifies public and recipient-encrypted user disclosures, mandatory audit disclosures, and enabled sender self-view disclosures directly from validated typed outputs. By default the test fetches the current root and lets `commitment_paths_at_root` return that root's authoritative snapshot height. To pin a specific snapshot, set the verified pair `CLAIRVEIL_E2E_ONE_PROOF_ROOT_HEX` and `CLAIRVEIL_E2E_ONE_PROOF_SNAPSHOT_HEIGHT` together.

Set `CLAIRVEIL_E2E_ONE_PROOF_BATCH_SHAPE` to run an actual selected localnet shape: `one-input-one-payment` (self-view enabled), `three-input-four-output` (private/public/recipient-encrypted with self-view enabled), `thirty-one-payments-plus-change` (self-view disabled), `exact-thirty-two-payments` (self-view enabled), or `explicit-zero-padding` (self-view disabled). Set it to `all` to run the full five-shape localnet matrix sequentially. The large 16/32 variants make 16 deposits and may need a higher `CLAIRVEIL_E2E_ONE_PROOF_BATCH_TIMEOUT_MS` than the 30-minute default, depending on local prover hardware.

The required `test:e2e:local:one-proof-all` release command reads its deployment,
wallet, prover, and timeout values from `CLAIRVEIL_E2E_LOCAL_*` variables. For
example, use `CLAIRVEIL_E2E_LOCAL_WALLET_MODULE`. An authenticated prover uses
`CLAIRVEIL_E2E_LOCAL_PROVER_BEARER_TOKEN`. To override the canonical route with
a local module, set `CLAIRVEIL_E2E_LOCAL_DEPOSIT_PROOF_MODULE`.
The unscoped variables above remain available to the standalone
`test:e2e:local` developer command.

The required Cosmos downstream testnet gate runs the complete flow and all five
pinned shapes. All deployment values below are mandatory; testnet mode
rejects local chain IDs and loopback RPC, REST, or prover URLs.

```bash
CLAIRVEIL_E2E_TESTNET_CHAIN_ID=<deployed-testnet-chain-id> \
CLAIRVEIL_E2E_TESTNET_RPC=https://rpc.testnet.example \
CLAIRVEIL_E2E_TESTNET_REST=https://rest.testnet.example \
CLAIRVEIL_E2E_TESTNET_PROVER_URL=https://prover.testnet.example \
CLAIRVEIL_E2E_TESTNET_PROVER_BEARER_TOKEN=<optional-prover-token> \
CLAIRVEIL_E2E_TESTNET_ACCOUNT_PREFIX=<account-prefix> \
CLAIRVEIL_E2E_TESTNET_SHIELDED_PREFIX=<shielded-prefix> \
CLAIRVEIL_E2E_TESTNET_DENOM=<native-denom> \
CLAIRVEIL_E2E_TESTNET_WALLET_MODULE=/absolute/path/to/wallet-adapter.mjs \
CLAIRVEIL_E2E_TESTNET_RELAYER_WALLET_MODULE=/absolute/path/to/relayer-wallet-adapter.mjs \
CLAIRVEIL_E2E_TESTNET_AUDIT_DISCLOSURE_PRIVKEY_HEX=<auditor-private-scalar-hex> \
npm run test:e2e:cosmos:testnet
```

For a release environment with the testnet, wallet, and prover credentials, run
`npm run verify:release:integration`. It validates the published wallet-contract
JSON Schema, required Go fixtures, the Cosmos localnet and testnet full flows and
every pinned one-proof shape, and the downstream EVM behavior described below; missing
required configuration fails instead of skipping. The release runner strips unscoped
`CLAIRVEIL_E2E_*` values and maps `CLAIRVEIL_E2E_LOCAL_*` and
`CLAIRVEIL_E2E_TESTNET_*` into separate child environments, so one deployment cannot
silently satisfy both gates.

Set `CLAIRVEIL_EVM_E2E_DRIVER` to an absolute path to an ESM module
exporting `runClairveilEvmE2E(context)`. The driver owns deployment,
wallet, RPC, and chain-specific query details and returns
`clairveil-evm-e2e-v1` evidence. The release validator independently
checks:

- every operation matches the configured ClairveilJS EVM adapter's calldata
  selector and action-specific privacy event rather than treating receipt status as enough;
- a positive deposit proves the runtime native denom equals the privacy asset
  denom and sends `amount == msg.value` to the configured precompile,
  attributes the event to the authenticated actor and fixed escrow funder,
  moves escrow/module/accounting balances by the exact amount, and appends one
  commitment;
- a downstream-policy rejection reverts every tracked balance, counter, leaf,
  and typed-scan cursor/summary/output change;
- a zero-value deposit succeeds without financial state changes, preserves
  actor/funder attribution, and still appends one commitment;
- the deposited note is recovered through `privacy_scan`;
- direct transfer binds the prepared and observed transaction, spends every
  input nullifier, matches commitment/recipient/amount evidence, recovers the
  output note, and independently binds the prepared audit and sender self-view
  digests to the complete typed-scan output and verified disclosure decodes. The owner
  prepares it and a distinct relayer submits the unchanged calldata/proof to
  prove the canonical creator-replacement rule;
- one-proof batch uses one proof and one transaction, atomically spends all
  inputs, re-hashes the complete aggregate operation evidence, matches its
  expected outputs against the independently recorded original payment request,
  and verifies public and recipient-encrypted user disclosure plus every
  payment/change/padding output's mandatory audit disclosure and all-or-none
  sender self-view. The authorized path also verifies its configured EIP-712
  signature, effective sender and
  executor attribution, profile-supported authorization kind, nonce consumption,
  and an actually reverted nonce replay of the exact successful calldata;
- the downstream chain actually executes all five v0.3.1 boundary shapes:
  1 input/1 payment, 3 inputs/4 outputs, 31 payments plus change, exactly 32
  payments, and explicit zero padding. The matrix is loaded directly from the
  pinned `privacy_batch_transfer_v1_contract.json` fixture and must match its
  exact input/payment amounts, output roles and amounts, disclosure modes, and
  self-view setting. Every shape must expose one proof, one transaction,
  complete typed outputs, spent nullifiers, and successful atomic reservation
  reconciliation;
- every successful EVM operation carries finality-policy evidence bound to the
  same transaction; the release driver revalidates canonical inclusion instead
  of treating receipt status as finality;
- direct and relay withdraw spend every input, change balances and accounting
  by the exact amount, use the exact withdraw tuple, and preserve the relay
  payload, recipient, chain, amount, and expiry. Relay preparation must bind the
  EVM candidate hash at `ProofReady`, and a distinct relayer must rebuild the
  same candidate before submission;
- actual reverted chain transactions prove transfer and direct-withdraw
  block-time expiry, cross-chain replay, output/disclosure substitution,
  duplicate nullifier/commitment, relay expiry extension, and relay recipient
  replacement are rejected without changing the snapshotted privacy state;
- missing receipts cannot mark success, while mixed reservation states and
  field-level evidence conflicts expose `OPERATION_STATE_MIXED` and
  `OPERATION_EVIDENCE_CONFLICT` details;
- every resulting deposit state satisfies the Clairveil reserve invariant.

An EVM integration driver that decrypts the mandatory audit plane must receive
the matching custody key out of band. The downstream full-flow driver uses
`CLAIRVEIL_EVM_E2E_AUDIT_DISCLOSURE_PRIVKEY_HEX`; keep this secret out of
browser profiles, evidence JSON, logs, and repository files.

`npm run test:e2e:evm` remains skippable for ordinary local development
when no driver is configured. `npm run test:e2e:evm:one-proof-all` is the
required downstream five-shape gate. `verify:release:integration` invokes it,
so a publish release cannot silently skip this downstream check.

`npm run test:e2e:evm-payable` is retained only as a compatibility alias for
the same full-flow gate; it no longer accepts deposit-only evidence.

`planOneProofPayroll(input, notes, { outputMode: "exact32" })` is available when an operation must explicitly fill all 32 batch output slots. `exact-32` remains a compatibility alias. It preserves payment/change ordering and appends zero-value `padding` notes; the strict Go fixture conformance suite creates and serializes all five representative 1/1, 3/4, 16/32 (31+change), exact-32, and explicit-padding shapes.

For restart-safe payroll, serialize a `createOneProofPayrollArtifact(...)`
checkpoint before each external boundary and store it encrypted (`0600` for
local files). The SDK verifies the canonical direct-signature domain, creator,
sole batch message, and exact TxRaw-derived identities; caller hashes are only
assertions.

After restart, `inspectOneProofPayrollArtifactRetry(...)` checks the network
transaction before every input nullifier. Only its one-use `retry_decision`
(valid for at most 30 seconds and never past payload expiry), the artifact, and
the authoritative manager may be passed to
`retransmitOneProofPayrollArtifact(...)`. That helper retransmits the exact
bytes and records `Submitted` or fail-closed `Unknown`; `ProofReady` requires
the current lease. See the [recovery guide](./docs/errors-and-recovery.md) for
marker idempotency and `Submitted`/`Unknown` retry rules.

Local mode uses these defaults, all overrideable through environment variables.
Testnet mode has no deployment defaults and requires the explicit values listed
above:

```bash
CLAIRVEIL_E2E_CHAIN_ID=clairveil-local-1
CLAIRVEIL_E2E_RPC=http://127.0.0.1:26657
CLAIRVEIL_E2E_REST=http://127.0.0.1:1317
CLAIRVEIL_E2E_PROVER_URL=http://127.0.0.1:8080
CLAIRVEIL_E2E_PROVER_BEARER_TOKEN=<optional-prover-token>
CLAIRVEIL_E2E_ACCOUNT_PREFIX=clair
CLAIRVEIL_E2E_SHIELDED_PREFIX=clairs
CLAIRVEIL_E2E_DENOM=uclair
CLAIRVEIL_E2E_COIN_TYPE=60 # reference Clairveil CLI; omit for CosmJS default 118
CLAIRVEIL_E2E_DEPOSIT_AMOUNT=10uclair
CLAIRVEIL_E2E_TRANSFER_AMOUNT=1uclair
CLAIRVEIL_E2E_WITHDRAW_AMOUNT=<same as CLAIRVEIL_E2E_TRANSFER_AMOUNT>
CLAIRVEIL_E2E_RELAYER_WALLET_MODULE=/absolute/path/to/relayer-wallet-adapter.mjs
CLAIRVEIL_E2E_AUDIT_DISCLOSURE_PRIVKEY_HEX=<audit-private-scalar>
```

Mnemonic-based E2E wallets accept either `CLAIRVEIL_E2E_COIN_TYPE` or a full `CLAIRVEIL_E2E_HD_PATH`, but never both. Wallet-module integrations remain responsible for their own derivation path.

The recommended wallet input is a module that exports a ClairveilJS-compatible wallet adapter or async factory:

Wallet factories receive only the frozen public deployment descriptor
`{ chainId, rpc, rest, accountPrefix, shieldedPrefix, denom }`. Prover bearer
tokens, audit private keys, and flow-control values are never passed to owner or
relayer wallet modules.

```js
// /absolute/path/to/wallet-adapter.mjs
export default async function createWallet(config) {
  return {
    async getAddress() {
      return "clair1...";
    },
    async getPubKeyHex() {
      return "...";
    },
    async signPrivacyRoot(messageBytes, context) {
      return wallet.signBytes(messageBytes, context); // Uint8Array or 0x-prefixed hex
    },
    async signDirect(signDoc, context) {
      return { signed, signature };
    }
  };
}
```

The optional deposit-proof override module must export `default`,
`createDepositProof`, or `depositProofProvider`. For Cosmos it receives exactly
the deep-frozen canonical v1 `{ version, payload }` request; SDK-built deposit
material, memo, creator, denom, encrypted note, seed, and chain ID are not
attached to the callback input. Return the canonical V1 response with the
commitment from the same request. The SDK validates the commitment and proof
framing before preparing the deposit.

```js
return {
  version: "v1",
  proof: {
    version: "v1",
    note_commitment_hex: request.payload.note_commitment_hex,
    proof_hex: proofHex
  }
};
```

```js
// /absolute/path/to/deposit-proof-provider.mjs
export async function createDepositProof(request) {
  return { proofHex: await proveDepositCircuit(request.payload) };
}
```

For a simple local signer, the e2e test also accepts `CLAIRVEIL_E2E_MNEMONIC` plus either `CLAIRVEIL_E2E_ROOT_SIGNATURE_BASE64` or `CLAIRVEIL_E2E_ROOT_SIGNATURE_HEX`. The separate relayer can likewise be supplied through `CLAIRVEIL_E2E_RELAYER_MNEMONIC` and optional `CLAIRVEIL_E2E_RELAYER_ADDRESS`. The root signature must match the owner account and pubkey; the relayer must resolve to a different transparent account. CosmJS offline signers do not sign Clairveil's privacy-root message by themselves.

## Production Privacy Boundary

ClairveilJS is designed so production wallets and DApps can keep privacy material on the client side. Treat the privacy root signature as secret material: for the same transparent address and pubkey, it can derive the wallet root seed again.

A production user-facing DApp must not send these values to an application server:

- privacy root signature or root seed
- spend, view, or disclosure private material
- decrypted notes or note store contents
- user disclosure private scalar
- prepared payloads or proofs unless the user experience explicitly treats the selected prover or relayer as a trusted party

The server side of a normal DApp should only proxy chain REST/RPC, prover HTTP, and tx broadcast endpoints. Run `deriveWalletPrivacyMaterial`, note scanning, deposit note creation, transfer preparation, withdraw preparation, and user disclosure decoding in the browser, wallet extension, or another client-controlled runtime.

Audit disclosure private scalars are different from user wallet root material, but they are still secrets. It is valid for ClairveilJS to accept an audit scalar when decoding audit disclosure. The scalar should live either in a trusted admin/backend environment or in a local auditor tool; do not collect it from public user-facing UI.

If a local demo or back-office tool uses a relay for convenience, do not copy that relay boundary into a production wallet without moving privacy material back to the client side.

## Browser DApp Client

For a production browser DApp, depend on the SDK directly and use the `browser-dapp` entrypoint. A public-node DApp does not need a Clairveil application server just to prepare privacy transactions: provide chain RPC/REST endpoints and a prover URL, then keep wallet privacy material in the browser or wallet-controlled runtime.

```js
import { createClairveilBrowserDappClient } from "clairveiljs/browser-dapp";

const clairveil = createClairveilBrowserDappClient({
  rpc: "https://rpc.example-chain.invalid",
  rest: "https://rest.example-chain.invalid",
  chainId: "example-1",
  accountPrefix: "example",
  shieldedPrefix: "examples",
  denom: "uexample",
  proverUrl: "https://prover.example.invalid",
  evmRpc: "https://evm-rpc.example-chain.invalid"
});

const deposit = await clairveil.prepareDeposit({
  address: walletAddress,
  pubKeyHex: walletPubKeyHex,
  signatureBase64: privacyRootSignatureBase64,
  amount: "1000000uexample"
});

// This Cosmos-style client returns deposit.signDoc for the wallet signDirect flow.
// For EVM, create the client with profile: { transport: "evm", ... };
// then prepareDeposit returns deposit.transaction for EIP-1193 submission.
```

For Cosmos, the default HTTP adapter sends the Core v0.4.0 canonical request to
`{proverUrl}/v1/prover/deposit`. The request contains only the versioned,
memo-free public-key, amount, asset-ID, randomness, and commitment payload. The
SDK rejects redirects, malformed/oversized responses, wrong versions or
commitments, and non-canonical 164-byte gnark BN254 proof frames before building
`MsgDeposit`. `proverBearerToken` is applied without placing credentials in the
URL. A local/WASM `depositProofProvider` or exact `profile.depositProofUrl`
remains an explicit override and uses the same canonical request/response
contract. EVM profile endpoint resolution is unchanged.

Every EVM-profile `prepareDeposit`, `prepareTransfer`, `prepareWithdraw`, and
`prepareRelayWithdraw` call also requires `evmWallet: { getChainId() }`. The
SDK checks that connected-wallet chain ID and the configured read-only
`evmRpc` chain ID both match `profile.evmChainId` before it creates a proof or
prepared transaction.

Browser-DApp `profile` is validated fail-closed against the Web client profile
contract at construction. Supply the required common fields (`id`, `label`,
`chainName`, wallet metadata, endpoints, denom/display metadata) and the
transport-specific fields. EVM profiles require MetaMask or Keplr EVM plus `evmRpc`,
`evmChainId`, `evmChainName`, precompile address, and both gas limits. Submit
the resulting EVM transaction with `sendEvmTransaction({ wallet,
transaction, ...reservationOptions })`, rather than calling the injected
provider directly, so the configured network is rechecked and reserved-note
broadcast lifecycle state is retained.

For a v0.3.1 payable deposit profile, also set
`evmDepositMode: "payable-exact-value"` and `evmNativeDenom` equal to the
profile's minimal `denom`. Both are fixed profile settings, not per-request
funding inputs.

`waitForEvmTransaction(txHash, { privacyTransaction, sender })` is the normal
EVM confirmation API. The original SDK-prepared transaction and actual
submitting EOA/executor are required. The method reads the receipt, full RPC
transaction, and active chain ID, then succeeds only when receipt status,
hash/from/to/input/value/network identity, and the action-specific privacy
event all agree and the selected `evmFinalityPolicy` verifies. There is no
generic default: configure confirmation depth, `safe`, `finalized`, or a
chain-owned `custom` policy. `receipt` remains an explicit low-finality mode
and requires a mined block number and block hash; it is never selected
implicitly. Depth and block-tag policies re-fetch the receipt and canonical
inclusion block and fail closed on a changed block hash.
For a
read-only EVM JSON-RPC method that has no higher-level ClairveilJS wrapper,
the browser client also exposes `evmJsonRpc<TResult>(method, params)`. It
uses the configured `evmRpc` endpoint and the client's query timeout; it does
not use the injected wallet provider and rejects methods outside its read-only
allowlist. It rejects a missing `evmRpc` endpoint. Do not use it for account access, signing, subscriptions, or
transaction submission.

```ts
const receipt = await clairveil.evmJsonRpc<{ blockNumber: string } | null>(
  "eth_getTransactionReceipt",
  [txHash]
);
```

For a local single-node demo, it is fine to run a helper server for faucet funding, local signer setup, auditor admin tools, or CORS/proxy convenience. Keep that helper out of the production privacy boundary: the DApp should still call ClairveilJS for root material derivation, note scanning, deposit preparation, transfer preparation, withdraw preparation, and user disclosure decoding.

## Quick Shape

```js
import {
  createClairveilClient,
  createHttpProverAdapter,
  createKeplrWalletAdapter,
  LocalStorageNoteStore
} from "clairveiljs";

const clairveil = createClairveilClient({
  rpc: "tcp://127.0.0.1:26657",
  rest: "http://127.0.0.1:1317",
  chainId: "clairveil-local-3",
  accountPrefix: "clair",
  shieldedPrefix: "clairs",
  defaultDenom: "uclair"
});

const proverAdapter = createHttpProverAdapter({
  baseURL: "http://127.0.0.1:8080"
});

const wallet = createKeplrWalletAdapter({
  keplr: window.keplr,
  chainId: "clairveil-local-3",
  accountPrefix: "clair"
});

const noteStore = new LocalStorageNoteStore({
  key: "clairveil:notes:keplr",
  allowPlaintext: true
});
```

`baseURL` may include a deployment path prefix. The adapter preserves it when appending Cosmos `/v1/prover/deposit`, `/v1/prover/transfer`, `/v1/prover/withdraw`, and the batch proof route; for example, `https://prover.example/tenant-a` calls `https://prover.example/tenant-a/v1/prover/deposit` for a Cosmos deposit proof.

The built-in `fetch` is invoked with redirects disabled. A custom `fetchImpl`
must independently guarantee that it never follows redirects and explicitly set
`proverTransportRedirectsDisabled: true`; otherwise the adapter rejects it
before sending any private prover payload.

`LocalStorageNoteStore` is intentionally opt-in because it stores decrypted wallet notes in plaintext browser storage. Use it only for local demos/tests; production wallets should store the same fields in an encrypted wallet database.

## EVM Privacy Precompile

EVM Clairveil chains submit state-changing privacy actions through the EVM privacy precompile, not direct Cosmos SDK tx broadcast. ClairveilJS still prepares the privacy payload in the browser, then converts the prepared message into direct/authorized `IPrivacy.deposit`, `transfer`, `withdraw`, multi-proof batch, or Clairveil v0.3.1 single-proof batch calldata.

Supported EVM scope: an EVM Clairveil chain may implement the default ClairveilJS
`IPrivacy` adapter ABI or supply a custom contract adapter with equivalent
Clairveil v0.3.1 effects and verification. The default adapter encodes the payable
`deposit((bytes,bytes,bytes))`,
`transfer((bytes,bytes,bytes[],bytes[],bytes[],bytes[],uint32,bytes,uint8,bytes,bytes,bytes,bytes,bytes,bytes,bytes,uint64))`,
and `withdraw((bytes,bytes,bytes,string,address,string,uint64))` calls. A chain
with a different call shape must provide `createEvmContractAdapter(...)`; a
custom adapter owns its contract encoding and receipt proof.

The EVM deposit tuple includes the same required `DepositCircuit` proof as
`MsgDeposit`: `{ noteCommitment, encryptedNote, proof }`. Its amount is bound
only by the exact native minimal-unit `msg.value`; the SDK defaults to
`payable-exact-value`. The transfer
tuple carries encrypted output notes, 2-byte `viewTags` aligned with
`newCommitments` and `cipherTexts`, user/audit disclosure, sender
`selfViewDisclosureDigest`/`selfViewDisclosurePayload`, and absolute
`expiresAtUnix`. Self-view is enabled by default and is omitted only by an
explicit opt-out. The withdraw tuple has no legacy output-note fields; never
send dummy `newNoteCommitment` or `encryptedNote` bytes.

```js
import {
  createClairveilEvmClient,
  createEip1193WalletAdapter
} from "clairveiljs/evm";

const wallet = createEip1193WalletAdapter({
  provider
});

const evmClairveil = createClairveilEvmClient({
  provider,
  contractAddress: targetChainPrivacyContractAddress,
  chainId: "evm-privacy-local-1",
  accountPrefix: "clair",
  shieldedPrefix: "clairs",
  defaultDenom: "uclair",
  nativeDenom: "uclair"
});

const deposit = evmClairveil.buildDepositTransaction({
  rootSeed,
  amount: "10uclair",
  proof: await proveDepositCircuit({ rootSeed, amount: "10uclair" })
});

await evmClairveil.sendTransaction(wallet, deposit.transaction);
```

### EVM Authorization Profiles

`authorizationKind` is an ABI-level `uint8`; ClairveilJS does not assign global
meaning to its values. Configure a target-chain authorization profile when the
application asks a wallet to sign an authorization. The profile owns the
accepted kinds and EIP-712 domain.

```js
import {
  createClairveilEvmClient,
  createEvmAuthorizationProfile
} from "clairveiljs/evm";

const authorizationProfile = createEvmAuthorizationProfile({
  supportedAuthorizationKinds: [1, 2, 3],
  typedDataDomain: { name: "Target EVM Privacy", version: "1" }
});

const evmClairveil = createClairveilEvmClient({
  contractAddress: targetChainPrivacyContractAddress,
  chainId: "target-chain-1",
  evmChainId: "0x539",
  authorizationProfile
});
```

Omit `supportedAuthorizationKinds` to permit every `uint8` value. The profile's
public `buildTypedData(...)` method applies the same kind and custom validation
policy as transaction construction. For a
non-canonical EIP-712 payload, supply an `EvmAuthorizationProfile` with its own
`buildTypedData(...)` callback to the EVM client or custom contract adapter. A
pre-signed authorization can be submitted without a typed-data builder.

An EVM browser profile requires `evmDepositMode: "payable-exact-value"` and
an `evmNativeDenom` identical to the profile denom. The default ClairveilJS
adapter verifies its operation-specific `Privacy*` event as well as receipt status;
custom downstream adapters must provide an equivalent receipt verifier:

For the browser client, use the same JSON-safe shape under
`profile.evmAuthorizationProfile`:

```js
evmAuthorizationProfile: {
  typedDataDomain: { name: "Target EVM Privacy", version: "1" },
  supportedAuthorizationKinds: [1, 2, 3]
}
```

```js
const evmClairveil = createClairveilEvmClient({
  provider,
  contractAddress: targetChainPrivacyContractAddress,
  chainId: "evm-privacy-local-1",
  accountPrefix: "clair",
  shieldedPrefix: "clairs",
  defaultDenom: "uclair",
  depositMode: "payable-exact-value",
  nativeDenom: "uclair"
});

const deposit = evmClairveil.buildDepositTransaction({
  rootSeed,
  amount: "10uclair",
  proof: await proveDepositCircuit({ rootSeed, amount: "10uclair" })
});

// value is derived as 0xa. A conflicting caller-supplied value is rejected.
await evmClairveil.sendTransaction(wallet, deposit.transaction);
```

In this mode the parsed deposit denom must equal `nativeDenom` and the minimal
unit amount is bound exactly to the EVM transaction value. Zero-value deposits
remain valid. The SDK never accepts a caller-selected funder: the target chain
must derive the actor from the authenticated EVM caller and use only its fixed
precompile escrow. Prepared deposit, transfer, and withdraw requests bind their
target, calldata, and value through submission; non-zero value is rejected for
transfer and withdraw.

For EVM transfer/withdraw, use the same ClairveilJS note scan, planner,
disclosure, and prover adapter flow as the Cosmos client. The final submit step
is different: Cosmos sends a `Msg*` sign doc, while EVM sends the canonical
precompile calldata. The configured precompile must preserve the required proof,
self-view, expiry, and exact withdraw tuple.

Privacy reads use Clairveil REST by default. An EVM chain without Clairveil REST
can provide a complete `PrivacyStateAdapter` backed by contract getters and/or
an indexer. `ClairveilJS`, the browser wallet facade, and the public facade all
route typed scan, tree/path, circuit, asset, reserve, disclosure, and nullifier
queries through that adapter while retaining the same SDK validators and
planner. Raw event methods remain diagnostic; wallet state still requires typed
`privacy_scan` data and fails closed. Adapter reads are bounded by the same
`queryTimeoutMs` and same-adapter `queryRetry` policy as built-in REST reads;
retry never switches to another adapter/provider.

Serializable `BrowserWalletProfile` and `ClairveilWebClientConfig` documents
remain complete deployment contracts and therefore require `rpc` and `rest`.
Only a runtime EVM profile passed directly to `ClairveilBrowserClient` may omit
those Cosmos endpoints, and only when the same constructor call supplies the
complete `PrivacyStateAdapter`.

For a CosmJS `OfflineSigner`, supply a separate root-signing function because standard OfflineSigners do not define Clairveil's arbitrary root message signature by themselves:

```js
import { createOfflineSignerWalletAdapter } from "clairveiljs";

const wallet = createOfflineSignerWalletAdapter({
  signer: offlineSigner,
  signPrivacyRoot: async messageBytes => {
    return kmsOrWalletSignBytes(messageBytes);
  }
});
```

## Wallet Root Material

`createWalletAdapter` is intentionally tiny. A wallet only needs to provide:

- transparent `clair1...` address
- transparent account pubkey bytes (`Keplr` normally provides a compressed secp256k1 pubkey)
- a `signPrivacyRoot` function that signs the Clairveil root message bytes and returns a `Uint8Array` or `0x`-prefixed hex string

```js
const material = await clairveil.deriveWalletPrivacyMaterial(wallet);

console.log(material.shieldedAddress);
console.log(material.disclosurePubKeyHex);
```

The derived `rootSeed` stays client-side and is used to scan notes, create new notes, sign note hashes, and derive the disclosure keypair.

## Deposit

`prepareDeposit` builds a Telescope-generated `MsgDeposit` and returns a Keplr-compatible sign doc. With a Cosmos `proverUrl`, it obtains and validates the Core v0.4.0 DepositCircuit proof automatically. A local/WASM provider can use the same canonical request/response helpers.

```js
import {
  buildDepositProofRequestV1,
  validateDepositProofResponseV1
} from "clairveiljs/prover";

const material = await clairveil.deriveWalletPrivacyMaterial(wallet);
const depositMaterial = clairveil.buildDepositMaterial({
  creator: material.address,
  rootSeed: material.rootSeed,
  amount: "10uclair"
});
const request = buildDepositProofRequestV1({ material: depositMaterial });
const response = await depositProofProvider(request);
const validated = validateDepositProofResponseV1(request, response);

const deposit = await clairveil.prepareDeposit({
  material,
  depositMaterial,
  amount: "10uclair",
  proofHex: validated.proof.proof_hex
});

const broadcast = await clairveil.signDirectAndBroadcast({
  wallet,
  signDoc: deposit.signDoc
});
if (!broadcast.ok) throw new Error(broadcast.error || "deposit was not confirmed");
await clairveil.confirmDeposit({
  txHash: broadcast.txHash,
  prepared: deposit
});
```

## Scan And Store Notes

```js
const scan = await clairveil.scanWalletNotes({
  wallet,
  noteStore,
  includeFoundNotes: true
});

console.log(scan.summary);
```

`includeFoundNotes: true` returns internal BigInt note objects for builders. Keep it off when serializing JSON directly.

Use `nextScanOptions` for cursor/resume UX instead of reconstructing the full typed cursor manually:

```js
const nextScan = await clairveil.scanWalletNotes({
  wallet,
  noteStore,
  ...scan.nextScanOptions
});
```

High-level wallet and spend scans use only Clairveil's typed `privacy_scan` (`privacy-scan-v2`). The SDK persists and resumes the complete `(height, globalSequence, outputIndex)` cursor, requests unfiltered summaries so zero-output withdrawals can advance it safely, and fails closed when the endpoint is unavailable or a typed page is malformed. Low-level diagnostics can explicitly request `scan_events` or `privacy_events`. Requests never switch sources on failure. With no typed cursor or explicit starting position, wallet scans restart at height zero.

For a one-proof transfer or withdraw, fetch all input paths from one verified root/height snapshot rather than mixing individual `merkle_path` responses:

```js
const pathProvider = await clairveil.createCommitmentPathSnapshotProvider({
  commitmentHexes: selectedNotes.map(note => note.commitment_hex),
  rootHex: verifiedTreeSnapshot.rootHex,
  snapshotHeight: verifiedTreeSnapshot.height
});

const firstPath = await pathProvider.lookupMerklePath(selectedNotes[0].commitment_hex);
```

The SDK requires 1–16 distinct commitments, verifies the exact requested root and height, and recomputes every depth-32 path before exposing the provider. A remote path query can reveal which input notes are being linked to the query provider; use a privacy-appropriate endpoint or network path.

## Transfer

Transfer planning is explicit because notes may need a self-merge before the final transfer.
Executable transfer preparation requires authoritative chain time. The requested expiry is
bound unchanged into the prover payload and signed `MsgTransfer`; browser time is not used.

```js
const latestChainBlockTimeUnix = await fetchLatestChainBlockTimeUnix();
const transfer = await clairveil.prepareTransfer({
  wallet,
  amount: "10uclair",
  recipient: "clairs1...",
  proverAdapter,
  allowPlanStep: false,
  chainNowUnix: latestChainBlockTimeUnix,
  expiresAtUnix: latestChainBlockTimeUnix + 1800
});

if (transfer.status === "self_merge_required") {
  // Ask the user to confirm the self transaction, then retry with allowPlanStep: true.
  console.log(transfer.plan.message);
} else if (transfer.status === "ready") {
  const broadcast = await clairveil.signDirectAndBroadcast({
    wallet,
    signDoc: transfer.signDoc,
    // Queried again after wallet signing; missing or malformed time fails closed.
    getChainNowUnix: fetchLatestChainBlockTimeUnix
  });
  if (!broadcast.ok) throw new Error(broadcast.error || "transfer was not confirmed");
}
```

Planner failures use stable error codes when raised through `assertPlanCanBuildTx`:

```js
import { ClairveilErrorCode, assertPlanCanBuildTx } from "clairveiljs";

try {
  assertPlanCanBuildTx(transfer.plan);
} catch (error) {
  if (error.code === ClairveilErrorCode.SELF_MERGE_REQUIRED) {
    // Show the self-merge confirmation UI.
  }
}
```

For selective disclosure:

```js
const chainNowUnix = await fetchLatestChainBlockTimeUnix();
await clairveil.prepareTransfer({
  wallet,
  amount: "10uclair",
  recipient: "clairs1...",
  proverAdapter,
  chainNowUnix,
  expiresAtUnix: chainNowUnix + 1800,
  userPrivacyPolicy: "amount-from-to",
  userDisclosureMode: "recipient-encrypted",
  userDisclosureTargetPubKeyHex: "ab".repeat(32)
});
```

Disclosure decode reports use a stable top-level handoff shape: `plane`, `policy`, `output_index`, `commitment_hex`, `digest_hex`, `verified`, `amount`, `asset_denom`, `from`, and `to`.

For direct transfers, prefer the validated `privacy-scan-v2` output over a
second raw diagnostic-event lookup. `queryPrivacyScan(...)` returns branded outputs;
raw protobuf-shaped objects are rejected. When `txHash` is supplied it is an
assertion and must match the selected output's chain-scan transaction hash.
On Cosmos-EVM chains this is the outer Cosmos/CometBFT hash, not the Ethereum
receipt hash; verify their relationship through the chain's indexed
`ethereumTxHash` evidence instead of comparing them directly. The decoder also
binds output index 0, commitment, policy, digest, and disclosure blinding.

```js
import { hexFromBytes } from "clairveiljs/core";

const page = await dapp.queryPrivacyScan({
  after: { height: 0, globalSequence: 0, outputIndex: 0 },
  outputLimit: 200,
  eventLimit: 200
});
const output = page.outputs.find(candidate =>
  hexFromBytes(candidate.commitment) === expectedCommitment
);
const scanTxHash = hexFromBytes(output.tx_hash);

const userReport = await dapp.decodeUserDisclosure({
  output,
  txHash: scanTxHash,
  address,
  pubKeyHex,
  signatureBase64
});

const auditReport = await dapp.decodeAuditDisclosure({
  output,
  txHash: scanTxHash,
  disclosurePrivKeyHex
});

console.log(userReport.verified, auditReport.plane);
```

Expiry-bound transfer and relay examples fetch authoritative time from the latest chain block. Keep the REST endpoint aligned with the client configuration, and fail closed if the latest block does not contain a valid timestamp.

```js
const chainRestEndpoint = "https://rest.example-chain.invalid";

async function fetchLatestChainBlockTimeUnix() {
  const response = await fetch(
    `${chainRestEndpoint}/cosmos/base/tendermint/v1beta1/blocks/latest`
  );
  if (!response.ok) {
    throw new Error(`latest block time query failed with HTTP ${response.status}`);
  }
  const data = await response.json();
  const value = data?.block?.header?.time ?? data?.sdk_block?.header?.time;
  const milliseconds = Date.parse(String(value || ""));
  if (!Number.isFinite(milliseconds)) {
    throw new Error("latest block response omitted a valid block time");
  }
  return Math.floor(milliseconds / 1000);
}
```

## Withdraw

Withdraw requires one exact-match note. If the planner returns `exact_note_required`, create the exact note with a shielded self-transfer first.

`MsgWithdraw` has no output note fields. Do not send legacy `newNoteCommitment`, `encryptedNote`, or dummy zero-byte output-note values.

```js
const withdraw = await clairveil.prepareWithdraw({
  wallet,
  amount: "5uclair",
  recipient: "clair1...",
  proverAdapter
});

if (withdraw.status === "ready") {
  const broadcast = await clairveil.signDirectAndBroadcast({
    wallet,
    signDoc: withdraw.signDoc,
    relayPayload: withdraw.payload,
    getChainNowUnix: fetchLatestChainBlockTimeUnix
  });
  if (!broadcast.ok) throw new Error(broadcast.error || "withdraw was not confirmed");
}
```

For relay withdraw, the wallet/DApp prepares a final payload and sends it to a product-defined relayer endpoint. Use the same `prepareRelayWithdraw(...)` call for Cosmos and EVM profiles. Cosmos returns a payload for relayer-side `MsgWithdraw` signing. EVM returns the same payload plus an `IPrivacy.withdraw` transaction request, but the relayer must still rebuild or byte-for-byte validate that transaction from the payload before broadcasting it from its own EVM account. Do not trust a client-supplied `transaction` without checking its `to`, `data`, `chainId`, recipient, expiry, and payload hash. The relative URLs below are same-origin local relayer boundaries; a distinct external relayer requires the handoff flow described under Note reservation. Both examples assume `reservationManager` has already been created with the complete setup in [Note reservation](#note-reservation).

```js
const latestChainBlockTimeUnix = await fetchLatestChainBlockTimeUnix();
const prepared = await clairveil.prepareRelayWithdraw({
  wallet,
  amount: "5uclair",
  recipient: "clair1...",
  proverAdapter,
  reservationManager,
  chainNowUnix: latestChainBlockTimeUnix
});
if (prepared.status !== "ready") {
  throw new Error(`relay withdraw preparation failed: ${prepared.plan?.status || prepared.status}`);
}

await reservationManager.markBroadcastAttempting(prepared.reservation.reservation_ids, {
  leaseToken: prepared.reservation.lease_token,
  reason: "same_origin_local_relayer_submit",
  metadata: { local_relayer: true }
});

const relayResponse = await fetch("/relayer/withdraw", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ payload: prepared.payload })
});
const { txHash } = await relayResponse.json();
await reservationManager.markSubmitted(prepared.reservation.reservation_ids, {
  leaseToken: prepared.reservation.lease_token,
  txHash
});
```

For an EVM profile, forward `prepared.transaction` to the relayer as a candidate transaction instead of asking the user wallet to send it. The relayer should reject it unless it matches the transaction it rebuilds from `prepared.payload`:

```js
const latestChainBlockTimeUnix = await fetchLatestChainBlockTimeUnix();
const prepared = await clairveil.prepareRelayWithdraw({
  walletType: "evm",
  evmWallet: { getChainId: () => ethereum.request({ method: "eth_chainId" }) },
  address,
  pubKeyHex,
  signatureBase64,
  amount: "5utest",
  recipient: "0x...",
  chainNowUnix: latestChainBlockTimeUnix,
  reservationManager
});
// The browser EVM client throws when relay-withdraw preparation cannot produce a ready result.

await reservationManager.markBroadcastAttempting(prepared.reservation.reservation_ids, {
  leaseToken: prepared.reservation.lease_token,
  txBytesHash: prepared.txBytesHash,
  reason: "same_origin_local_relayer_submit",
  metadata: { local_relayer: true }
});

const relayResponse = await fetch("/relayer/evm-withdraw", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    payload: prepared.payload,
    transaction: prepared.transaction
  })
});
const { txHash } = await relayResponse.json();
await reservationManager.markSubmitted(prepared.reservation.reservation_ids, {
  leaseToken: prepared.reservation.lease_token,
  txHash
});
```

```js
const latestChainBlockTimeUnix = await fetchLatestChainBlockTimeUnix();
const relay = await relayerClient.createRelayWithdrawSignDoc({
  payload,
  relayer: relayerAddress,
  pubKeyHex: relayerPubKeyHex,
  chainNowUnix: latestChainBlockTimeUnix,
  expectedChainId: "clairveil-1",
  expectedRecipient: payload.recipient
});

await relayerClient.signDirectAndBroadcast({
  wallet: relayerWallet,
  signDoc: relay.signDoc,
  relayPayload: relay.payload,
  // Fetch the latest chain block time again after any signing delay.
  getChainNowUnix: fetchLatestChainBlockTimeUnix
});
```

### Note Reservations

Wallets and DApps that can prepare multiple private transactions concurrently should pass a reservation manager into `prepareTransfer(...)`, `prepareWithdraw(...)`, and `prepareRelayWithdraw(...)`; `prepareTransferBatch(...)` requires one unconditionally. The manager filters already-reserved notes before planning, records the selected notes while proofs are being built, renews leases during SDK proof/payload construction, and returns reservation metadata on prepared results. After a prepared result is handed back to wallet UI or a relayer flow, callers can keep the lease fresh with `heartbeatLease(...)`/`renewLease(...)`.

```js
import {
  createBrowserReservationStore,
  createNoteReservationManager,
  reservationStatuses
} from "clairveiljs/reservation";

const reservationStateText = new TextEncoder();
const reservationStateKeyMaterial = await crypto.subtle.importKey(
  "raw", material.rootSeed, "HKDF", false, ["deriveKey"]
);
const reservationStateKey = await crypto.subtle.deriveKey({
  name: "HKDF",
  hash: "SHA-256",
  salt: reservationStateText.encode(`${chainId}:${address}`),
  info: reservationStateText.encode("clairveil/reservation-state/v1")
}, reservationStateKeyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
const encryptReservationState = async state => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, reservationStateKey,
    reservationStateText.encode(JSON.stringify(state))
  );
  return { version: 1, iv: [...iv], ciphertext: [...new Uint8Array(ciphertext)] };
};
const decryptReservationState = async value => {
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(value.iv) }, reservationStateKey,
    new Uint8Array(value.ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
};

const reservationStore = createBrowserReservationStore({
  namespace: `${chainId}:${address}`,
  requireLocks: true,
  encodeState: encryptReservationState,
  decodeState: decryptReservationState
});

const reservationManager = createNoteReservationManager({
  store: reservationStore,
  ownerKeyId: `${chainId}:${address}`,
  indexKey: material.rootSeed,
  // Optional: the SDK generates a fresh worker id when this is omitted.
  leaseOwner: `browser-tab:${crypto.randomUUID()}`
});

const latestChainBlockTimeUnix = await fetchLatestChainBlockTimeUnix();
const prepared = await clairveil.prepareRelayWithdraw({
  wallet,
  amount: "5uclair",
  recipient: "clair1...",
  proverAdapter,
  reservationManager,
  chainNowUnix: latestChainBlockTimeUnix
});

if (prepared.reservation?.reservation_ids?.length) {
  console.log(prepared.reservation.reservations[0].status === reservationStatuses.ProofReady);
}

```

Use a namespace that is stable for the chain and wallet identity. `indexKey` is required and should come from wallet-private material, such as the privacy root seed; do not use a public account id as the default reservation lookup key. `unsafeAllowPublicIndexKey: true` exists only for single-user demos that knowingly accept that weaker privacy boundary. A reservation manager always requires an explicit `store`; it never silently creates an in-memory store. `createBrowserReservationStore(...)` uses IndexedDB and requires the Web Locks API by default so two tabs cannot reserve the same note at the same time. It fails closed when IndexedDB is unavailable; `unsafeAllowMemoryFallback: true` is an explicit demo/test-only opt-in. Production callers must provide paired `encodeState`/`decodeState` callbacks that encrypt the complete reservation state at rest. `unsafeAllowPlaintext: true` is an explicit demo/test-only opt-in; reservation records include operational metadata such as amounts, transaction evidence, and timestamps. For single-flow tests, callers may explicitly pass `new MemoryReservationStore()`, but it does not protect another tab or process and does not survive restart.

The example derives a non-extractable, namespace-separated AES-GCM key from the wallet-private root seed. Applications may instead load an equivalent stable key from their secure key-management layer, but must never persist that key beside the ciphertext.

When deriving a reservation lookup key directly, use `nullifierLookupKeyFromHex(indexKey, nullifierHex)` for 32-byte nullifier hex strings. `nullifierLookupKey(indexKey, nullifier)` treats string nullifiers as raw UTF-8 labels and rejects hex-shaped nullifier strings to avoid accidental mismatches.

The SDK prepares reservations through `Reserved -> Proving -> ProofReady`.
`Proving` and `ProofReady` hold a worker lease; keep a caller-supplied
`leaseOwner` unique per tab or worker. Reservation stores expose only validated
creation, CAS, lease, and reconciliation methods. The exact transition and
evidence matrix is in the [state machine](./docs/reservation-state-machine.md).

- High-level submission requires both `reservationManager` and the prepared
  `reservation`. Signed Cosmos transfers also require `getChainNowUnix`;
  relay/withdraw submission requires the matching payload and fresh chain time,
  and EVM requests require the expected network and matching encoding options.
  The SDK decodes or rebuilds relay transactions, strips unbound sender/gas/fee
  fields, and rejects payload mismatches before RPC.
- Cosmos signing derives and persists the exact TxRaw `txHash` before RPC and
  rejects mismatched broadcast or indexed hashes. A caller-owned restart fence
  may use synchronous `beforeBroadcast(identity)` immediately before RPC.
- Custom integrations call `markBroadcastAttempting(...)` at the external
  boundary, `markSubmitted(...)` only after submission, and `markUnknown(...)`
  for ambiguity. `signDocHash` alone never proves submission.
- Payroll retries cross the RPC boundary through
  `retransmitOneProofPayrollArtifact(...)`; an idempotent marker result is not
  retry authority. `ProofReady` requires the artifact's current lease.
- Persist `recordRelayHandoff(...)` before exposing a relay payload. After
  handoff, reconcile chain evidence instead of releasing by TTL or cancellation.

```js
await reservationManager.recordRelayHandoff(
  prepared.reservation.reservation_ids,
  {
    leaseToken: prepared.reservation.lease_token,
    payloadHash: prepared.payload.payload_hash
  }
);

const relayResponse = await sendToExternalRelayer(prepared.payload);
const inclusion = await findIncludedRelayTransaction(relayResponse.txHash);
await reservationManager.recordRelayTransactionEvidence({
  operationId: prepared.reservation.reservations[0].operation_id,
  payloadHash: prepared.payload.payload_hash,
  txHash: inclusion.txHash,
  checkedHeight: inclusion.height,
  transactionIncludedConfirmed: true,
  payloadHashMatched: true
});
```

- Only `Reserved` may be released automatically. `Proving`/`ProofReady` failures
  are quarantined in `ManualReview`; expired `ProofReady` recovery requires the
  dedicated exact-transaction/all-input-unspent procedure, not mere tx absence.
- Resolve `ManualReview` only with operator evidence. Failed EVM receipts and
  other post-broadcast failures require both transaction and nullifier evidence.
  See the [recovery guide](./docs/errors-and-recovery.md) for these procedures.

Reservations can also carry operation success evidence. Nullifier spent proves that an input note was consumed, but payroll/payment success additionally requires matching persisted transaction identity and output evidence. High-level `prepareTransfer(...)` now derives `expectedRecipientHash` and `expectedAmountHash` from the actual recipient and canonical coin for both Cosmos and EVM; caller-supplied hash fields are optional assertions and fail preparation if they disagree. `markProofReady(...)` accepts direct-item fields such as `expectedOutputCommitment`, `expectedDisclosureDigest`, `expectedRecipientHash`, `expectedAmount`, `expectedAmountHash`, `expectedDenom`, `batchItemIndex`, and `batchItemIndexKnown`. The one-proof high-level batch path instead stores one `expectedOperationEvidenceHash` on every input reservation and returns the full `operationEvidence.expected_outputs` list separately; each entry binds item ID, output index, commitment, recipient hash, amount/asset, and user/audit/self-view disclosure digests. Reconciliation must validate the aggregate hash and every per-item entry before reporting item success. Custom low-level integrations can use `hashRecipient(recipient, { shieldedPrefix })` and `hashAmount(denom, amount)` from `clairveiljs/reservation`; both reject empty identity fields, and the latter accepts only non-negative uint64 minimal-denom amounts before computing SHA-256 over canonical `denom:amount`.

Scan migrations must treat a note as spendable only when its latest nullifier check explicitly records `nullifierStatus: "unspent"`. Older cached `isSpent: false` entries, missing responses, malformed responses, and query failures are unverified and must stay out of the planner until revalidated.

When later calling `reconcileSpentNotes(...)`, include matching tx/event evidence under `operationSuccessEvidence` or `successEvidence`. For an EVM-tagged reservation, success requires both the persisted network `txHash` and prepared `txBytesHash` to match, an explicit successful receipt, `evmTransactionVerified: true`, `evmPrivacyReceiptVerified: true`, `evmFinalityVerified: true`, and all expected operation/output evidence. The structured result from `waitForEvmTransaction(...)` contains those EVM fields and can be supplied as `txResult`; a request-binding hash or receipt status alone cannot succeed. Untagged external reservations use the generic identity matcher. `signDocHash` is only a supplemental mismatch guard and cannot establish chain execution by itself. A bare `txResult: { code: 0 }` also has no identity and cannot succeed. Nullifier spent alone is not enough. For a multi-input operation, include spent evidence for every linked input in the same reconcile call. Incomplete evidence records `ManualReview` across the linked operation, while an explicit identity or expected-output mismatch records `ConflictSpent` with `operation_success_evidence_errors`. Confirmed spent inputs remain quarantined in both cases, and a later complete evidence set atomically resolves every linked reservation to the same operation outcome. Only custom low-level callers using reservations solely as note locks may leave `operationSuccessEvidenceRequired` unset and keep operation success checks in their downstream operation database.

Operation-level retry diagnostics are structured. `OPERATION_STATE_MIXED` exposes `error.details.reservations` as `{ reservation_id, status, operation_status? }` records. `OPERATION_EVIDENCE_CONFLICT` exposes `error.details.conflicts` with `reservation_id`, a normalized `field` such as `tx_hash`, `commitment`, `digest`, or `amount`, the exact `source_field`, `reason`, and available `expected`/`actual` values. Initial reconciliation conflicts are still persisted before control returns: the same records are stored in `metadata.operation_success_evidence_conflicts`, and Reference Payroll also returns them as `reconciliation.error_code` and `reconciliation.error_details` when manual review is required.

## Async Prover Jobs

The default `createHttpProverAdapter` is a synchronous HTTP request. For a remote prover that returns job IDs, wrap submit/poll functions with `createAsyncJobProverAdapter`.

```js
import { createAsyncJobProverAdapter } from "clairveiljs";

const proverAdapter = createAsyncJobProverAdapter({
  submitTransferJob: request => fetchJSON("/proof-jobs/transfer", request),
  submitWithdrawJob: request => fetchJSON("/proof-jobs/withdraw", request),
  submitBatchTransferJob: request => fetchJSON("/proof-jobs/batch-transfer", request),
  getJob: jobId => fetchJSON(`/proof-jobs/${jobId}`),
  intervalMs: 1000,
  timeoutMs: 300000
});
```

Pass only the submit handlers your remote prover supports. A one-proof batch-only prover can use `submitBatchTransferJob` and `getJob` without implementing legacy transfer or withdraw jobs.

## Tests

From this folder:

```bash
npm run check
npm run typecheck
npm test
npm pack --dry-run
```
