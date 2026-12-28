import { createPrivacyIdentity, type PublicPrivacyIdentity } from "clairveiljs/wallet-kernel";
import { prepareAuditWitnessV2, type AuditWitnessInputV2 } from "clairveiljs/audit-witness-v2";
import { createAuditWitnessNativeBackendV2 } from "clairveiljs/audit-witness-node";
import { prepareDepositMaterialV2 } from "clairveiljs/preparation-v2";
import { encodeEvmPrivacyRequestV2, type EvmDepositRequestV2 } from "clairveiljs/evm-v2";
import { assertReserveCollateralizedV2 } from "clairveiljs/reserve-v2";
import { scanNotes as scanAuditNotesV2 } from "clairveiljs/scan-v2";
import { serializeFoundNoteV2,deserializeFoundNoteV2 } from "clairveiljs/note-store-v2";

async function auditWorkflowTypes(input: AuditWitnessInputV2, request: EvmDepositRequestV2) {
  const backend=await createAuditWitnessNativeBackendV2({executablePath:"/trusted/native",sha256:"00".repeat(32)});
  const prepared=await prepareAuditWitnessV2({...input,backend});prepared.clear();
  const material=prepareDepositMaterialV2({rootSeed:input.rootSeed,amount:1n<<64n,denom:"uclair"});material.clear();
  const encoded:string=encodeEvmPrivacyRequestV2("deposit",request);
  const reserve=assertReserveCollateralizedV2({},"uclair");
  const scan=await scanAuditNotesV2({rootSeed:input.rootSeed,preprocessedFoundNotes:input.notes,includeFoundNotes:true});
  if(scan.foundNotes?.[0]){const note=deserializeFoundNoteV2(serializeFoundNoteV2(scan.foundNotes[0]));const height:string=note.height;void height;}
  // @ts-expect-error amounts must not be lossy JS numbers.
  prepareDepositMaterialV2({rootSeed:input.rootSeed,amount:1,denom:"uclair"});
  return {encoded,reserve};
}
void auditWorkflowTypes;
import {
  marshalNotePlaintextV2, unmarshalNotePlaintextV2, encryptNoteForTransferV2,
  decryptTransferNoteV2, unmarshalDisclosurePlaintextV2, computeDisclosureDigestV2,
  verifyDisclosureDigestV2, decryptDisclosureV2, type NoteV2Input
} from "clairveiljs/protocol-v2";
import { privacyFixedV2 as rootPrivacyFixedV2 } from "clairveiljs";

function fixedV2TypeContract(input: NoteV2Input, ciphertext: Uint8Array, digest: string) {
  const format: "privacy-fixed-v2" = rootPrivacyFixedV2;
  const note = unmarshalNotePlaintextV2(marshalNotePlaintextV2(input));
  const amount: bigint = note.amount;
  const encrypted = encryptNoteForTransferV2(note, digest, 0);
  decryptTransferNoteV2(encrypted.ciphertext, 19n, { outputCommitment: digest, outputIndex: 0, viewTag: encrypted.viewTag });
  const disclosure = unmarshalDisclosurePlaintextV2(ciphertext);
  const localDigest: bigint = computeDisclosureDigestV2(disclosure, "batch");
  const verified: true = verifyDisclosureDigestV2(disclosure, digest, "transfer");
  // @ts-expect-error amounts cannot be lossy JS numbers.
  marshalNotePlaintextV2({ ...input, amount: 1 });
  // @ts-expect-error digest scheme must be explicitly selected.
  computeDisclosureDigestV2(disclosure);
  // @ts-expect-error deposit envelopes cannot be decoded as disclosures.
  decryptDisclosureV2(ciphertext, 19n, 1);
  // @ts-expect-error canonical private scalars are bigint, never JS numbers.
  decryptTransferNoteV2(ciphertext, 19);
  void [format, amount, localDigest, verified];
}
import { parseAmount128, amount128ToJSON, sumAmounts128, sumAmountTotals } from "clairveiljs/amount";
import { createNote128, normalizeNote128, normalizeFoundNote128 } from "clairveiljs/note128";
import { planTransferNotesV2, planTransferBatchNotesV2, planWithdrawNotesV2 } from "clairveiljs/planner-v2";
import { planOneProofPayrollV2, type PayrollInputV2 } from "clairveiljs/reference-payroll-v2";
import { prepareOneProofPayrollOperation as prepareLegacyPayrollOperation } from "clairveiljs/reference-payroll";
import { CURVE_BASE as amountTestPoint, parseAmount128 as rootParseAmount128 } from "clairveiljs";

function uint128PlanningTypes(input: PayrollInputV2) {
  const amount: bigint = parseAmount128("18446744073709551616");
  const json: string = amount128ToJSON(amount);
  const value = createNote128({ spendPubKey: amountTestPoint, viewPubKey: amountTestPoint, amount });
  const found = normalizeFoundNote128({ note: value, nullifier: "00".repeat(32), height: 1n });
  const height: string = found.height;
  const normalizedAmount: bigint = normalizeNote128(value).amount;
  // @ts-expect-error Compact V1 note aliases are retired.
  normalizeNote128({ am: "1" });
  // @ts-expect-error PascalCase inventory aliases are retired.
  normalizeFoundNote128({ Note: value, Nullifier: "00".repeat(32) });
  void [height, normalizedAmount];
  const plan = planTransferNotesV2({ notes: [], amount });
  const model: "uint128" = plan.amountModel;
  planTransferBatchNotesV2({ amounts: [amount, "1uclair"] });
  planWithdrawNotesV2({ amount });
  sumAmountTotals([sumAmounts128([amount, 0n]), rootParseAmount128(amount)]);
  const payroll = planOneProofPayrollV2(input, []);
  const total: bigint = payroll.total_payroll_amount;
  const treasuryAmount: bigint = payroll.operations[0].input_notes[0].amount;
  void treasuryAmount;
  // @ts-expect-error V2 planning has no circuit identity and cannot feed the V1 preparer.
  prepareLegacyPayrollOperation({ operation: payroll.operations[0] });
  // @ts-expect-error Reject JS numbers even when currently safe.
  parseAmount128(1);
  // @ts-expect-error Numeric note amounts cannot enter the uint128 model.
  createNote128({ spendPubKey: amountTestPoint, viewPubKey: amountTestPoint, amount: 1 });
  // @ts-expect-error Numeric planning amounts are not accepted.
  planTransferNotesV2({ amount: 1 });
  // @ts-expect-error Aggregate inputs are arrays, not a decimal string iterable.
  sumAmounts128("12");
  void [json, value, model, total];
}
void uint128PlanningTypes;
import {
  AuditAuthorizationV2, MsgDepositV2, QueryAuditConfigurationResponseV2,
  createClairveilV2Registry, msgDepositV2TypeUrl
} from "clairveiljs/cosmos-v2";
import { MsgTransferV2 as RootMsgTransferV2 } from "clairveiljs";
import { MsgDeposit as GeneratedMsgDepositV2 } from "clairveiljs/generated/clairveil/privacy/v2/tx.js";
import { QueryAuditKeyRequest as GeneratedQueryAuditKeyV2 } from "clairveiljs/generated/clairveil/privacy/v2/query";

const auditV2: AuditAuthorizationV2 = { keyId: new Uint8Array(), epoch: 18446744073709551615n, envelope: new Uint8Array() };
const depositV2: GeneratedMsgDepositV2 = MsgDepositV2.fromPartial({
  amount: "340282366920938463463374607431768211455uclair", expiresAtUnix: 9223372036854775807n, audit: auditV2
});
const auditHeightV2: bigint = QueryAuditConfigurationResponseV2.fromPartial({ initialHeight: auditV2.epoch }).initialHeight;
const v2TypeUrl: "/clairveil.privacy.v2.MsgDeposit" = msgDepositV2TypeUrl;
createClairveilV2Registry().encode({ typeUrl: v2TypeUrl, value: depositV2 });
RootMsgTransferV2.fromPartial({ audit: auditV2 });
GeneratedQueryAuditKeyV2.fromPartial({ epoch: auditHeightV2 });
// @ts-expect-error Amounts remain exact strings, never JS numbers.
MsgDepositV2.fromPartial({ amount: 1 });
// @ts-expect-error uint64 fields require bigint to preserve precision.
AuditAuthorizationV2.fromPartial({ epoch: Number.MAX_SAFE_INTEGER });
// @ts-expect-error int64 fields require bigint to preserve precision.
MsgDepositV2.fromPartial({ expiresAtUnix: 1 });
import type { Keplr } from "@keplr-wallet/types";
import {
  createKeplrChainWalletAdapter, createOfflineSignerChainWalletAdapter, createEip1193ChainWalletAdapter,
  type KeplrChainProvider, type Eip1193ChainProvider, type CosmosSignDoc
} from "clairveiljs/chain-wallet";
// Check the installed signer contract directly: the 0.39.0 package barrel also
// loads registry declarations that reference development-only dependencies.
import type { OfflineDirectSigner } from "../node_modules/@cosmjs/proto-signing/build/signer.js";

async function ordinaryChainWalletTypes(keplr: Keplr, offline: OfflineDirectSigner, provider: Eip1193ChainProvider) {
  const injected: KeplrChainProvider = keplr;
  const chainKeplr = createKeplrChainWalletAdapter({ keplr, chainId: "synthetic-chain-1" });
  const chainOffline = createOfflineSignerChainWalletAdapter({ signer: offline, chainId: "synthetic-chain-1" });
  const chainEvm = createEip1193ChainWalletAdapter({ provider, chainId: "0x539" });
  const cosmosActor = await chainKeplr.connect();
  const evmActor = await chainEvm.getActor();
  const document: CosmosSignDoc = { bodyBytes: new Uint8Array(), authInfoBytes: new Uint8Array(), chainId: cosmosActor.chainId, accountNumber: 0n };
  const response = await chainOffline.signDirect(document, await chainOffline.getActor());
  const accountNumber: bigint = response.signed.accountNumber;
  await chainKeplr.signDirect(document, cosmosActor);
  await chainKeplr.signDirect(document, cosmosActor, { signal: new AbortController().signal });
  await chainEvm.sendTransaction({ to: "0x" + "12".repeat(20), value: "0x1" }, evmActor);
  await chainEvm.sendTransaction({ to: "0x" + "12".repeat(20) }, evmActor, { signal: new AbortController().signal });
  // @ts-expect-error Cancellation options require an actual AbortSignal.
  chainKeplr.signDirect(document, cosmosActor, { signal: true });
  // @ts-expect-error Dispatch requires a separately captured actor.
  chainKeplr.signDirect(document);
  // @ts-expect-error Dispatch requires a separately captured actor.
  chainEvm.sendTransaction({ to: evmActor.address });
  // @ts-expect-error Actor namespaces cannot be substituted.
  chainKeplr.signDirect(document, evmActor);
  // @ts-expect-error Actor namespaces cannot be substituted.
  chainEvm.sendTransaction({ to: evmActor.address }, cosmosActor);
  // @ts-expect-error The ordinary adapter exposes no legacy root signer.
  chainKeplr.signPrivacyRoot();
  // @ts-expect-error The ordinary EVM adapter exposes no legacy root signer.
  chainEvm.signPrivacyRoot();
  // @ts-expect-error Public actors have no RootSeed.
  void cosmosActor.rootSeed;
  // @ts-expect-error Public transaction inputs have no private payload.
  chainEvm.sendTransaction({ to: evmActor.address, rootSeed: new Uint8Array(32) }, evmActor);
  // @ts-expect-error An explicit network is required.
  createEip1193ChainWalletAdapter({ provider });
  void accountNumber;
  void injected;
}
void ordinaryChainWalletTypes;

const custodyIdentity = createPrivacyIdentity({ rootSeed: new Uint8Array(32) });
const custodyPublicIdentity: PublicPrivacyIdentity = custodyIdentity.publicIdentity;
void custodyPublicIdentity.shieldedAddress;
// @ts-expect-error Public identity projections do not expose RootSeed.
void custodyPublicIdentity.rootSeed;
// @ts-expect-error Public identity projections do not expose private key pairs.
void custodyPublicIdentity.spend;
// @ts-expect-error Ordinary chain actors are separate from privacy identity construction.
createPrivacyIdentity({ rootSeed: new Uint8Array(32), address: "synthetic-actor" });
// @ts-expect-error Root signatures are not accepted by the independent constructor.
createPrivacyIdentity({ signatureBase64: "synthetic-signature" });

import { deriveShieldedAddress, derivePrivacyMaterial, hexFromBytes } from "clairveiljs/core";
import { createNoteReservationManager as createRootNoteReservationManager } from "clairveiljs";
import { createClairveilPublicClient } from "clairveiljs/browser-public";
import {
  createPrivacyStateAdapter,
  type PrivacyStateAdapter
} from "clairveiljs/privacy-state";
import {
  createEvmFinalityPolicy,
  waitForEvmFinality,
  type EvmFinalityEvidence
} from "clairveiljs/evm-finality";
import {
  ClairveilBrowserDappClient,
  createClairveilBrowserDappClient,
  type BrowserProverAdapter,
  type CosmosDepositProofProvider,
  type DepositProofProvider,
  type BrowserCosmosWalletProfile,
  type BrowserEvmPrivacyStateAdapterProfile,
  type BrowserWalletProfile,
  type BrowserWalletType,
  type ClairveilBrowserClientOptions,
  type ClairveilWebClientConfig,
  type DecodeAuditDisclosureInput,
  type DecodeSelfViewDisclosureInput,
  type PrepareDepositInput,
  type PreparedCosmosDeposit,
  type PreparedDeposit,
  type PreparedEvmDeposit,
  type PrepareRelayWithdrawInput,
  type PrepareCosmosRelayWithdrawInput,
  type PrepareEvmRelayWithdrawInput,
  type PreparedCosmosRelayWithdraw,
  type PreparedEvmRelayWithdraw,
  type PreparedRelayWithdraw,
  type PreparedRelayWithdrawSignDoc,
  type DirectOperationEvidenceHashes as BrowserDirectOperationEvidenceHashes,
  type PrepareTransferInput,
  type PrepareCosmosTransferInput,
  type PrepareEvmTransferInput,
  type PrepareDefaultEvmProfileTransferInput,
  type PrepareCosmosTransferBatchInput,
  type PrepareEvmTransferBatchInput,
  type PrepareExplicitCosmosTransferBatchInput,
  type PreparedCosmosTransfer,
  type PreparedCosmosTransferBatch,
  type PreparedEvmTransferBatch,
  type FinalizedCosmosPreparedBatchTransfer,
  type FinalizedEvmPreparedBatchTransfer,
  type PreparedEvmTransfer,
  type PreparedTransfer,
  type PrepareWithdrawInput,
  type PrepareCosmosWithdrawInput,
  type PreparedCosmosWithdraw,
  type PreparedEvmWithdraw,
  type PreparedWithdraw,
  type ScanWalletNotesInput,
  type ScanWalletNotesResult
} from "clairveiljs/browser-dapp";
import {
  decodeBatchAuditDisclosureFromScanOutput,
  decodeBatchSelfViewDisclosureFromScanOutput,
  decodeBatchUserDisclosureFromScanOutput,
  type BatchPrivacyScanDisclosureOutputV2,
  type DisclosureReport
} from "clairveiljs/disclosure";
import {
  buildTransferMsgFromPayloadAndProof,
  type NullifierStatusReader,
  type PreparedTransferPayload,
  type PreparedTransferProof,
  type PreparedWithdrawProverPayload,
  type PreparedWithdrawPayload,
  type WithdrawMessage
} from "clairveiljs/payload";
import {
  buildPreparedTransferV5Payload,
  validateCanonicalGroth16ProofBytes,
  type PreparedTransferV5Payload
} from "clairveiljs/transfer-v5";
import {
  createPrivacyScanValidationStateV2,
  scanNotes,
  type ValidatedPrivacyScanOutputV2,
  type ValidatedPrivacyScanPageV2
} from "clairveiljs/scan";
import type { PreparedBatchTransferPayload } from "clairveiljs/batch-transfer";
import {
  clairveilConformanceBundleVersion,
  noteReservationContractVersionV3,
  validateNoteReservationContractV3,
  runClairveilConformanceFixtures,
  type NoteReservationContractV3
} from "clairveiljs/conformance";
import {
  createClairveilClient,
  createClairveilRegistry,
  MsgWithdraw,
  type BatchTransferOperationEvidence,
  type PreparedTransfer as CosmosPreparedTransfer,
  type BatchOperationEvidenceHashes,
  type DirectOperationEvidenceHashes as CosmosDirectOperationEvidenceHashes,
  type ReserveResponse,
  type SignDocBase64
} from "clairveiljs/cosmos";
import { planTransferBatchNotes } from "clairveiljs/planner";
import {
  analyzeNotePreparation,
  buildOneProofPayrollOperationEvidence,
  createOneProofPayrollArtifact,
  createOneProofPayrollBatchSignDoc,
  inspectOneProofPayrollArtifactRetry,
  oneProofPayrollOperationEvidenceHash,
  markOneProofPayrollReservationBroadcastAttempting,
  markOneProofPayrollReservationSubmitted,
  createDisclosureKeyRegistry,
  planOneProofPayroll,
  prepareOneProofPayrollOperation,
  parseOneProofPayrollArtifact,
  provePreparedOneProofPayrollOperation,
  reconcileOneProofPayrollOperationEvidence,
  reconcileOneProofPayrollReservation,
  resumeOneProofPayrollArtifact,
  retransmitOneProofPayrollArtifact,
  type NotePreparationReport,
  type OneProofPayrollArtifact,
  type InspectedOneProofPayrollArtifactRetry,
  type OneProofPayrollOperationEvidence,
  type OneProofPayrollReservationBatch,
  type PreparedOneProofPayrollOperation,
  type ProvenOneProofPayrollOperation,
  type PayrollInput,
  type PayrollPlan,
  serializeOneProofPayrollArtifact
} from "clairveiljs/reference-payroll";
import {
  createAssetRegistryResolverV1,
  type NormalizedAssetRegistryEntryV1,
  type NormalizedAssetRegistryQueryResponseV1
} from "clairveiljs/asset-registry";
import type { FoundNote } from "clairveiljs/note";
import {
  createNoteReservationManager,
  hashAmount,
  hashRecipient,
  MemoryReservationStore,
  reservationHeartbeatIntervalMs,
  type InitialNoteReservationRecord,
  type ReservationBatch,
  type ReservationRelayTransactionEvidence
} from "clairveiljs/reservation";
import {
  bech32AddressToEvm,
  createClairveilEvmClient,
  createEvmContractAdapter,
  createEip1193WalletAdapter,
  deriveEvmPrivacyMaterial,
  evmAddressToBech32,
  evmPrivacyPrecompileAbi,
  type Eip1193WalletAdapter,
  functionSelector
} from "clairveiljs/evm";
import type { WalletAdapterLike } from "clairveiljs/wallet-adapter";
import type { MsgDeposit as GeneratedMsgDepositWithExtension } from "clairveiljs/generated/clairveil/privacy/v1/tx.js";
import {
  createAsyncJobProverAdapter,
  createHttpDepositProofProvider,
  createHttpDepositProofProviderV1,
  createHttpProverAdapter,
  type BatchTransferProverAdapter,
  type DepositProverAdapter,
  type DepositProofRequestV1,
  type DepositProofResponseV1,
  type ProverAdapter
} from "clairveiljs/prover";

const rootSeed = new Uint8Array(32);
const validatedCanonicalProofFrame: Uint8Array = validateCanonicalGroth16ProofBytes(
  new Uint8Array(164)
);
void validatedCanonicalProofFrame;
const testPrivacyContractAddress = "0x0000000000000000000000000000000000000900";
const conformanceBundleLabel: "v0.3.1" = clairveilConformanceBundleVersion;
void conformanceBundleLabel;
const decodedCosmosWithdraw = MsgWithdraw.decode(new Uint8Array());
const decodedCosmosWithdrawRecipient: string = decodedCosmosWithdraw.recipient;
const clairveilRegistry = createClairveilRegistry();
const encodedCosmosWithdraw: Uint8Array = clairveilRegistry.encode({
  typeUrl: MsgWithdraw.typeUrl,
  value: MsgWithdraw.fromPartial({ recipient: decodedCosmosWithdrawRecipient })
});
void encodedCosmosWithdraw;
// @ts-expect-error Registry codecs need fromPartial or create for value construction.
createClairveilRegistry([["/example.Incomplete", {
  encode: () => ({ finish: () => new Uint8Array() }),
  decode: () => ({})
}]]);
// @ts-expect-error V5 preparation requires the fixed-circuit input contract.
buildPreparedTransferV5Payload({});
const batchOnlyAsyncProver = createAsyncJobProverAdapter({
  submitBatchTransferJob: async () => ({ job_id: "batch-job" }),
  getJob: async () => ({ status: "completed" })
});
const batchOnlyAsyncProverContract: BatchTransferProverAdapter = batchOnlyAsyncProver;
void batchOnlyAsyncProverContract;
// @ts-expect-error Batch-only async adapters do not expose Cosmos deposit proving.
batchOnlyAsyncProver.proveDeposit;
const depositOnlyAsyncProver = createAsyncJobProverAdapter({
  submitDepositJob: async (request, options) => {
    const amount: string = request.payload.amount;
    const signal: AbortSignal | undefined = options?.signal;
    void amount;
    void signal;
    return { job_id: "deposit-job" };
  },
  getJob: async () => ({ status: "completed" }),
  sleepImpl: async (ms, options) => {
    const signal: AbortSignal | undefined = options?.signal;
    void ms;
    void signal;
  }
});
const depositOnlyAsyncProverContract: DepositProverAdapter = depositOnlyAsyncProver;
void depositOnlyAsyncProverContract.proveDeposit;
// @ts-expect-error Deposit-only async adapters do not expose transfer proving.
depositOnlyAsyncProver.proveTransfer;
// @ts-expect-error The canonical HTTP prover adapter requires a base URL binding.
createHttpProverAdapter();
// @ts-expect-error An empty options object cannot establish a prover origin.
createHttpProverAdapter({});
const requiredHttpProverAdapter = createHttpProverAdapter({
  baseURL: "https://prover.example",
  bearerToken: "token",
  timeoutMs: 30_000,
  maxResponseBytes: 1_048_576,
  proverTransportRedirectsDisabled: true,
  fetchImpl: fetch
});
// @ts-expect-error A custom prover fetch must attest that redirects are disabled.
createHttpProverAdapter({
  baseURL: "https://prover.example",
  fetchImpl: fetch
});
const requiredHttpProverCapabilities: ProverAdapter & BatchTransferProverAdapter & DepositProverAdapter =
  requiredHttpProverAdapter;
void requiredHttpProverCapabilities.proveDeposit;
declare const transferProofPayloadForTypes: PreparedTransferV5Payload;
declare const withdrawProofPayloadForTypes: PreparedWithdrawProverPayload;
declare const batchProofPayloadForTypes: PreparedBatchTransferPayload;
void requiredHttpProverAdapter.proveTransfer(transferProofPayloadForTypes);
void requiredHttpProverAdapter.proveTransfer({
  version: "v2",
  payload: transferProofPayloadForTypes
});
// @ts-expect-error Explicit transfer envelopes require their exact version.
requiredHttpProverAdapter.proveTransfer({ payload: transferProofPayloadForTypes });
// @ts-expect-error Explicit transfer envelopes require their payload.
requiredHttpProverAdapter.proveTransfer({ version: "v2" });
// @ts-expect-error Explicit transfer envelopes reject falsy versions.
requiredHttpProverAdapter.proveTransfer({ version: "", payload: transferProofPayloadForTypes });
void requiredHttpProverAdapter.proveWithdraw(withdrawProofPayloadForTypes);
void requiredHttpProverAdapter.proveWithdraw({
  version: "v2",
  payload: withdrawProofPayloadForTypes
});
// @ts-expect-error Explicit withdraw envelopes require their exact version.
requiredHttpProverAdapter.proveWithdraw({ payload: withdrawProofPayloadForTypes });
// @ts-expect-error Explicit withdraw envelopes require their payload.
requiredHttpProverAdapter.proveWithdraw({ version: "v2" });
// @ts-expect-error Explicit withdraw envelopes reject falsy versions.
requiredHttpProverAdapter.proveWithdraw({ version: "", payload: withdrawProofPayloadForTypes });
void requiredHttpProverAdapter.proveBatchTransfer(batchProofPayloadForTypes);
void requiredHttpProverAdapter.proveBatchTransfer({
  version: "v1",
  payload: batchProofPayloadForTypes
});
// @ts-expect-error Explicit batch envelopes require their exact version.
requiredHttpProverAdapter.proveBatchTransfer({ payload: batchProofPayloadForTypes });
// @ts-expect-error Explicit batch envelopes require their payload.
requiredHttpProverAdapter.proveBatchTransfer({ version: "v1" });
// @ts-expect-error Explicit batch envelopes reject falsy versions.
requiredHttpProverAdapter.proveBatchTransfer({ version: "", payload: batchProofPayloadForTypes });
const legacyDepositHttpProvider = createHttpDepositProofProvider({
  url: "https://legacy-deposit.example/prove"
});
const canonicalDepositHttpProvider = createHttpDepositProofProviderV1({
  url: "https://cosmos-deposit.example/v1/prover/deposit",
  bearerToken: "token"
});
declare const exactDepositRequestForTypes: DepositProofRequestV1;
declare const depositSignalForTypes: AbortSignal;
void canonicalDepositHttpProvider(exactDepositRequestForTypes, {
  signal: depositSignalForTypes
}).then(response => {
  void response.proof.proof_hex;
  void response.proof.note_commitment_hex;
  // @ts-expect-error Cosmos deposit proofs only expose nested fields.
  void response.proof_hex;
  // @ts-expect-error The commitment also belongs to the nested proof.
  void response.note_commitment_hex;
});
void canonicalDepositHttpProvider({
  request: exactDepositRequestForTypes,
  signal: depositSignalForTypes
});
// @ts-expect-error Canonical wire requests cannot mix in execution controls.
canonicalDepositHttpProvider({
  ...exactDepositRequestForTypes,
  signal: depositSignalForTypes
});
// @ts-expect-error The Core v0.4 exact-endpoint constructor requires an explicit URL binding.
createHttpDepositProofProviderV1();
void legacyDepositHttpProvider;
void canonicalDepositHttpProvider;
const depositOnlyBrowserProver: BrowserProverAdapter = {
  async proveDeposit(request) {
    const normalized = request.payload ? request : request.request;
    return {
      version: "v1",
      proof: {
        version: "v1",
        note_commitment_hex: normalized!.payload.note_commitment_hex,
        proof_hex: "40".repeat(164)
      }
    };
  }
};
void depositOnlyBrowserProver;
const hybridDepositProofProvider: DepositProofProvider = async input => {
  const canonicalPayload = input.payload;
  const legacyMaterial = input.material;
  void canonicalPayload;
  void legacyMaterial;
  return {};
};
void hybridDepositProofProvider;
const canonicalCosmosDepositProofResponse = (
  request: DepositProofRequestV1
): DepositProofResponseV1 => ({
  version: "v1",
  proof: {
    version: "v1",
    note_commitment_hex: request.payload.note_commitment_hex,
    proof_hex: "40".repeat(164)
  }
});
const canonicalCosmosDepositProofProvider: CosmosDepositProofProvider = async request => {
  const amount: string = request.payload.amount;
  void amount;
  return canonicalCosmosDepositProofResponse(request);
};
// @ts-expect-error Cosmos callbacks must return the exact nested v1 response.
const legacyFlatCosmosDepositProofProvider: CosmosDepositProofProvider = async request => ({
  proof_hex: "40".repeat(164),
  note_commitment_hex: request.payload.note_commitment_hex
});
void legacyFlatCosmosDepositProofProvider;
declare const evmProfileForDepositProviderTypes: BrowserEvmPrivacyStateAdapterProfile;
declare const cosmosProfileForDepositProviderTypes: BrowserCosmosWalletProfile;
declare const unionProfileForDepositProviderTypes: BrowserWalletProfile;
// @ts-expect-error An EVM profile cannot be paired with a canonical Cosmos deposit provider.
createClairveilBrowserDappClient({
  profile: evmProfileForDepositProviderTypes,
  depositProofProvider: canonicalCosmosDepositProofProvider
});
new ClairveilBrowserDappClient({
  profile: evmProfileForDepositProviderTypes,
  // @ts-expect-error The constructor must enforce the same profile/provider transport binding.
  depositProofProvider: canonicalCosmosDepositProofProvider
});
// @ts-expect-error An explicit union generic must still preserve EVM/profile provider correlation.
createClairveilBrowserDappClient<BrowserWalletType>({
  profile: evmProfileForDepositProviderTypes,
  depositProofProvider: canonicalCosmosDepositProofProvider
});
// @ts-expect-error The union-generic constructor cannot pair EVM with a Cosmos provider.
new ClairveilBrowserDappClient<BrowserWalletType>({
  profile: evmProfileForDepositProviderTypes,
  depositProofProvider: canonicalCosmosDepositProofProvider
});
// @ts-expect-error A union profile must be narrowed before selecting a transport-specific provider.
createClairveilBrowserDappClient({
  profile: unionProfileForDepositProviderTypes,
  depositProofProvider: canonicalCosmosDepositProofProvider
});
// @ts-expect-error Intersecting a widened option union with EVM must retain the EVM provider contract.
const invalidWidenedProviderOptions: ClairveilBrowserClientOptions<BrowserWalletType> & {
  profile: BrowserEvmPrivacyStateAdapterProfile;
} = {
  profile: evmProfileForDepositProviderTypes,
  depositProofProvider: canonicalCosmosDepositProofProvider
};
void invalidWidenedProviderOptions;
createClairveilBrowserDappClient<"cosmos">({
  profile: cosmosProfileForDepositProviderTypes,
  depositProofProvider: canonicalCosmosDepositProofProvider
});
createClairveilBrowserDappClient<"evm">({
  profile: evmProfileForDepositProviderTypes,
  depositProofProvider: hybridDepositProofProvider
});
const canonicalCosmosProviderClient = createClairveilBrowserDappClient({
  depositProofProvider: canonicalCosmosDepositProofProvider
});
createClairveilBrowserDappClient({
  depositProofProvider: request => {
    const amount: string = request.payload.amount;
    // @ts-expect-error Cosmos constructor callbacks do not expose legacy material.
    request.material;
    void amount;
    return canonicalCosmosDepositProofResponse(request);
  }
});
const resolvedCanonicalCosmosProvider = canonicalCosmosProviderClient.depositProofProvider(
  canonicalCosmosDepositProofProvider,
  "cosmos"
);
declare const canonicalDepositProofRequest: DepositProofRequestV1;
if (resolvedCanonicalCosmosProvider) {
  void resolvedCanonicalCosmosProvider(canonicalDepositProofRequest);
}
const resolvedProfilelessEvmProvider = canonicalCosmosProviderClient.depositProofProvider(
  hybridDepositProofProvider,
  "evm"
);
if (resolvedProfilelessEvmProvider) {
  void resolvedProfilelessEvmProvider({ material: {} });
}
// @ts-expect-error A canonical Cosmos provider cannot serve an explicit EVM operation.
canonicalCosmosProviderClient.depositProofProvider(canonicalCosmosDepositProofProvider, "evm");
const legacyEvmProviderClient = createClairveilBrowserDappClient({
  transport: "evm",
  depositProofProvider: hybridDepositProofProvider
});
new ClairveilBrowserDappClient<"evm">({
  transport: "evm",
  depositProofProvider: hybridDepositProofProvider
});
// @ts-expect-error An explicit EVM generic requires a runtime transport/profile discriminator.
new ClairveilBrowserDappClient<"evm">({
  depositProofProvider: hybridDepositProofProvider
});
// @ts-expect-error Runtime defaults to Cosmos when explicit EVM options are omitted.
new ClairveilBrowserDappClient<"evm">();
createClairveilBrowserDappClient({
  transport: "evm",
  depositProofProvider: input => {
    void input.material;
    return {};
  }
});
const resolvedLegacyEvmProvider = legacyEvmProviderClient.depositProofProvider(
  hybridDepositProofProvider,
  "evm"
);
if (resolvedLegacyEvmProvider) {
  void resolvedLegacyEvmProvider({ material: {} });
}
const evmProfileProviderClient = createClairveilBrowserDappClient({
  profile: evmProfileForDepositProviderTypes,
  depositProofProvider: hybridDepositProofProvider
});
const resolvedEvmProfileProvider = evmProfileProviderClient.depositProofProvider(
  hybridDepositProofProvider,
  "evm"
);
if (resolvedEvmProfileProvider) {
  void resolvedEvmProfileProvider({ material: {} });
}
// @ts-expect-error A profiled EVM client cannot resolve a Cosmos deposit provider.
evmProfileProviderClient.depositProofProvider(canonicalCosmosDepositProofProvider, "cosmos");
// @ts-expect-error Batch-only job provers must not promise legacy transfer support.
batchOnlyAsyncProver.proveTransfer;
const shielded: string = deriveShieldedAddress(rootSeed, { shieldedPrefix: "demos" });
const payrollInput: PayrollInput = {
  company_id: "company-a",
  payroll_id: "payroll-a",
  batch_id: "batch-a",
  denom: "udemo",
  items: [{ item_id: "item-a", employee_id: "employee-a", recipient_address: shielded, amount: "7" }]
};
const payrollPreparation: NotePreparationReport = analyzeNotePreparation(payrollInput, [{
  note_id: "treasury-a",
  owner_key_id: "owner-a",
  nullifier_lookup_key: "lookup-a",
  denom: "udemo",
  amount: "7"
}], { shieldedPrefix: "demos" });
const payrollPlan: PayrollPlan = planOneProofPayroll(payrollInput, [{
  note_id: "treasury-a",
  owner_key_id: "owner-a",
  nullifier_lookup_key: "lookup-a",
  denom: "udemo",
  amount: "7"
}], { shieldedPrefix: "demos" });
const exact32PayrollPlan: PayrollPlan = planOneProofPayroll(payrollInput, [{
  note_id: "treasury-exact32",
  owner_key_id: "owner-a",
  nullifier_lookup_key: "lookup-exact32",
  denom: "udemo",
  amount: "7"
}], { outputMode: "exact32", shieldedPrefix: "demos" });
const payrollRegistry = createDisclosureKeyRegistry([{
  key_id: "employee-key-v1",
  scope: "employee",
  subject_id: "employee-a",
  public_key_hex: "11".repeat(32),
  version: "v1",
  active: true
}]);
const payrollRegistryEntry: string = payrollRegistry.lookupDisclosureKey("employee", "employee-a").public_key_hex;
const preparedPayrollOperation: Promise<PreparedOneProofPayrollOperation> = prepareOneProofPayrollOperation({
  operation: payrollPlan.operations[0],
  asset_registry: { canonical_denom: "udemo", asset_id: new Uint8Array(32) },
  chain_id: "demo-1",
  expires_at_unix: 4_102_448_400,
  audit_key_id: "audit-key",
  audit_key_epoch: 1,
  audit_disclosure_target_pubkey: new Uint8Array(32),
  disable_self_view_disclosure: true,
  signer: { signNoteHash: async () => new Uint8Array(64) }
});
async function provePayrollOperationTypes(): Promise<void> {
  const prepared = await preparedPayrollOperation;
  const payrollSignDoc = {
    bodyBytes: "AA==",
    authInfoBytes: "AA==",
    chainId: "demo-1",
    accountNumber: "0"
  };
  const operationEvidence: OneProofPayrollOperationEvidence = buildOneProofPayrollOperationEvidence(prepared);
  const operationEvidenceHash: string = oneProofPayrollOperationEvidenceHash(operationEvidence);
  const proven: ProvenOneProofPayrollOperation = await provePreparedOneProofPayrollOperation(prepared, {
    proveBatchTransfer: async payload => ({
      version: "batch-transfer-proof-v1",
      request_payload_hash: payload.payload_hash,
      proof: "AA=="
    })
  }, {
    creator: "demo1example",
    checkNullifiers: async nullifiers => new Map(nullifiers.map(nullifier => [nullifier, false]))
  });
  await createOneProofPayrollBatchSignDoc(proven, {
    cosmosClient: {
      createBatchTransferSignDoc: async () => payrollSignDoc
    },
    signer: "demo1example",
    pubKeyHex: "02".padEnd(66, "0"),
    gasLimit: 1,
    feeAmount: [{ denom: "udemo", amount: "10" }]
  });
  await reconcileOneProofPayrollOperationEvidence({
    prepared,
    operation_evidence: operationEvidence,
    tx_failed: true,
    checkNullifiers: async nullifiers => new Map(nullifiers.map(nullifier => [nullifier, false]))
  });
  const reservationBatch = {} as OneProofPayrollReservationBatch;
  await reconcileOneProofPayrollReservation({
    reservationManager,
    reservationBatch,
    prepared,
    operationEvidence,
    txFailed: true,
    checked_height: 123,
    checkedHeight: "123",
    tx_hash_checked: "TX-HASH",
    txHashChecked: "TX-HASH",
    checkNullifiers: async nullifiers => new Map(nullifiers.map(nullifier => [nullifier, false]))
  });
  await reconcileOneProofPayrollReservation({
    reservationManager,
    reservationBatch,
    prepared,
    operationEvidence,
    txFailed: true,
    checkedHeight: 123,
    // @ts-expect-error Checked transaction hashes must be strings.
    txHashChecked: true,
    checkNullifiers: async nullifiers => new Map(nullifiers.map(nullifier => [nullifier, false]))
  });
  const artifact: OneProofPayrollArtifact = createOneProofPayrollArtifact({
    prepared,
    execution: proven,
    reservationBatch,
    signDoc: payrollSignDoc,
    signedTxBytes: new Uint8Array([1, 2, 3])
  });
  const restoredArtifact: OneProofPayrollArtifact = parseOneProofPayrollArtifact(serializeOneProofPayrollArtifact(artifact));
  const resumedAction: "prove" | "create-sign-doc" | "sign-transaction" | "retransmit-signed-transaction" | "manual-review" = resumeOneProofPayrollArtifact(restoredArtifact).next_action;
  const retryInspection: InspectedOneProofPayrollArtifactRetry = await inspectOneProofPayrollArtifactRetry(restoredArtifact, {
    queryTransaction: async (): Promise<"not-found"> => "not-found",
    checkNullifiers: async nullifiers => new Map(nullifiers.map(nullifier => [nullifier, false]))
  });
  const retryAction: "reconcile-succeeded" | "manual-review" | "prove" | "create-sign-doc" | "sign-transaction" | "retransmit-signed-transaction" = retryInspection.next_action;
  void retryAction;
  if (retryInspection.next_action === "retransmit-signed-transaction") {
    await retransmitOneProofPayrollArtifact(restoredArtifact, {
      reservationManager,
      nowUnix: 1_700_000_000,
      retryDecision: retryInspection.retry_decision,
      broadcastSignedTx: async (bytes, context) => ({ bytes, hash: context.tx_bytes_hash })
    });
  }
  // @ts-expect-error Exact payroll retransmit requires an inspect-issued retry decision.
  await retransmitOneProofPayrollArtifact(restoredArtifact, {
    reservationManager,
    nowUnix: 1_700_000_000,
    broadcastSignedTx: async () => ({})
  });
  await markOneProofPayrollReservationBroadcastAttempting(reservationManager, reservationBatch, proven, {
    artifact,
    reason: "cosmos_broadcast_tx_sync"
  });
  await markOneProofPayrollReservationBroadcastAttempting(reservationManager, reservationBatch, proven, {
    // @ts-expect-error A Cosmos payroll marker derives identity from a verified signed artifact.
    txHash: "ab".repeat(32),
    txBytesHash: "ab".repeat(32),
    signDocHash: "cd".repeat(32)
  });
  await markOneProofPayrollReservationSubmitted(reservationManager, reservationBatch, proven, {
    txHash: "cd".repeat(32),
    txBytesHash: "cd".repeat(32),
    signDocHash: "ef".repeat(32)
  });
  // @ts-expect-error Cosmos payroll submission requires all three exact identity fields.
  await markOneProofPayrollReservationSubmitted(reservationManager, reservationBatch, proven, {
    txHash: "cd".repeat(32),
    txBytesHash: "cd".repeat(32)
  });
  void operationEvidenceHash;
  void exact32PayrollPlan;
  void resumedAction;
}
void provePayrollOperationTypes;
const material = derivePrivacyMaterial({
  address: "demo1example",
  pubKeyHex: "02".padEnd(66, "0"),
  signatureBase64: "AQID",
  shieldedPrefix: "demos"
});
const prefixedHexRootSigner: WalletAdapterLike = {
  address: "demo1example",
  pubKeyHex: "02".padEnd(66, "0"),
  signPrivacyRoot: () => "0xabc"
};
const byteRootSigner: WalletAdapterLike = {
  address: "demo1example",
  pubKeyHex: "02".padEnd(66, "0"),
  signPrivacyRoot: async () => new Uint8Array([1, 2, 3])
};
const unprefixedStringRootSigner: WalletAdapterLike = {
  address: "demo1example",
  pubKeyHex: "02".padEnd(66, "0"),
  // @ts-expect-error signPrivacyRoot plain strings are ambiguous; use 0x-prefixed hex or bytes.
  signPrivacyRoot: async () => "ab".repeat(64)
};
const eip1193Wallet = createEip1193WalletAdapter({
  provider: {
    request: async () => "0xabc"
  }
});
const eip1193WalletAdapterLike: WalletAdapterLike = eip1193Wallet;
async function deriveEvmAccount(keplr: import("@keplr-wallet/types").Keplr) {
  const { address, signatureBase64, pubKeyHex } = await deriveEvmPrivacyMaterial({ provider: keplr.ethereum, accountPrefix: keplrEvmProfile.accountPrefix, shieldedPrefix: keplrEvmProfile.shieldedPrefix });
  const client = createClairveilBrowserDappClient({ profile: keplrEvmProfile });
  const signed = await client.signEvmPrivacyRoot({ provider: keplr.ethereum, account: "0x" + pubKeyHex });
  signed.walletType satisfies "evm";
  client.derivePrivacyAccount(signed);
  return { address, signatureBase64, pubKeyHex } satisfies Record<string, string>;
}
void deriveEvmAccount;
const eip1193TypedWallet: Eip1193WalletAdapter = eip1193Wallet;
const evmPreparationWallet: Pick<Eip1193WalletAdapter, "getChainId"> = eip1193Wallet;
const cosmos = createClairveilClient({
  rpc: "http://127.0.0.1:26657",
  rest: "http://127.0.0.1:1317",
  restEndpoints: ["http://127.0.0.1:1317"],
  chainId: "demo-1",
  accountPrefix: "demo",
  shieldedPrefix: "demos",
  defaultDenom: "udemo",
  queryTimeoutMs: 30000,
  queryRetry: {
    retries: 2,
    baseDelayMs: 250,
    maxDelayMs: 1500,
    jitter: true,
    retryStatuses: [408, 429, 502, 503, 504]
  },
  nullifierFailover: false,
  merklePathFailover: false,
  enableExperimentalBatchTransfer: true
});
cosmos.buildDepositMessage({
  creator: "demo1sender",
  root_seed: rootSeed,
  amount: "1udemo",
  proof: new Uint8Array(164)
});
const validatedDepositMaterial = cosmos.validateDepositMaterial({
  creator: "demo1sender",
  rootSeed,
  amount: "1udemo"
});
const validatedDepositCommitment: Uint8Array = validatedDepositMaterial.message.noteCommitment;
void validatedDepositCommitment;
declare const cosmosTransferSignDocInput: Parameters<typeof cosmos.prepareTransfer>[0];
declare const cosmosTransferBatchSignDocInput: Parameters<typeof cosmos.prepareTransferBatch>[0];
declare const cosmosWithdrawSignDocInput: Parameters<typeof cosmos.prepareWithdraw>[0];
// @ts-expect-error Cosmos sign-doc helpers cannot return an executionBuilder artifact.
cosmos.createTransferSignDoc({ ...cosmosTransferSignDocInput, executionBuilder: async () => ({}) });
// @ts-expect-error Cosmos sign-doc helpers cannot return an executionBuilder artifact.
cosmos.createTransferBatchSignDoc({ ...cosmosTransferBatchSignDocInput, executionBuilder: async () => ({}) });
// @ts-expect-error Cosmos sign-doc helpers cannot return an executionBuilder artifact.
cosmos.createWithdrawSignDoc({ ...cosmosWithdrawSignDocInput, executionBuilder: async () => ({}) });
declare const privacyStateAdapterImplementation: PrivacyStateAdapter;
const privacyStateAdapter = createPrivacyStateAdapter(privacyStateAdapterImplementation);
const adapterOnlyEvmProfile: BrowserEvmPrivacyStateAdapterProfile = {
  id: "evm-adapter-only",
  label: "EVM adapter only",
  chainName: "EVM adapter only",
  chainId: "evm-only-1",
  transport: "evm",
  wallet: "metamask",
  accountPrefix: "clair",
  shieldedPrefix: "clairs",
  denom: "uclair",
  displayDenom: "CLAIR",
  coinDecimals: 6,
  proverUrl: "https://prover.example",
  evmRpc: "https://evm.example",
  evmChainId: "0x539",
  evmChainName: "EVM adapter only",
  evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900",
  evmNativeDenom: "uclair",
  evmGasLimit: "0x989680",
  evmSendGasLimit: "0x5208"
};
const adapterOnlyBrowserClient = new ClairveilBrowserDappClient({
  profile: adapterOnlyEvmProfile,
  privacyStateAdapter
});
const keplrEvmProfile: BrowserEvmPrivacyStateAdapterProfile = { ...adapterOnlyEvmProfile, wallet: "keplr", accountPrefix: "testevm" };
void keplrEvmProfile;
const adapterOnlyBrowserStateAdapter: Readonly<PrivacyStateAdapter> | null = adapterOnlyBrowserClient.privacyStateAdapter;
const adapterOnlyClient = createClairveilClient({
  chainId: "evm-only-1",
  privacyStateAdapter
});
const adapterTree: Promise<object> = adapterOnlyClient.fetchTreeState();
const confirmationPolicy = createEvmFinalityPolicy({ mode: "confirmations", confirmations: 12 });
const finalityEvidence: Promise<Readonly<EvmFinalityEvidence>> = waitForEvmFinality({
  txHash: `0x${"12".repeat(32)}`,
  receipt: {},
  rpc: async () => null,
  policy: confirmationPolicy
});
const publicClient = createClairveilPublicClient({
  rest: "http://127.0.0.1:1317",
  restEndpoints: ["http://127.0.0.1:1317"],
  queryTimeoutMs: 30000,
  queryRetry: false,
  merklePathFailover: false
});
const assetRegistryResolver = createAssetRegistryResolverV1({
  fetchAssetByDenom: async () => ({
    mapping_version: "privacy-asset-registry-v1",
    asset: { canonical_denom: "udemo", asset_id: new Uint8Array(32) }
  }),
  fetchAssetByID: async () => ({
    mapping_version: "privacy-asset-registry-v1",
    asset: { canonical_denom: "udemo", asset_id: new Uint8Array(32) }
  })
});
const publicAssetQuery: Promise<NormalizedAssetRegistryQueryResponseV1> = publicClient.queryAssetByDenom("udemo");
const cosmosAssetQuery: Promise<NormalizedAssetRegistryQueryResponseV1> = cosmos.queryAssetByID("01".repeat(32));
const resolvedAsset: Promise<NormalizedAssetRegistryEntryV1> = assetRegistryResolver.resolveAsset("udemo");
const endpointSetOnlyCosmos = createClairveilClient({
  rpc: "http://127.0.0.1:26657",
  restEndpoints: ["http://127.0.0.1:1317", "http://127.0.0.2:1317"],
  chainId: "demo-1"
});
const endpointSetOnlyPublic = createClairveilPublicClient({
  restEndpoints: ["http://127.0.0.1:1317", "http://127.0.0.2:1317"]
});
publicClient.fetchPrivacyEvents({ limit: 10 });
publicClient.fetchScanEvents({ afterHeight: 1, afterSequence: 2, limit: 10 });
publicClient.fetchScanEvents({
  afterHeight: 9007199254740993n,
  afterSequence: "9007199254740993",
  limit: 10
});
publicClient.fetchAuditableTransfers({ eventTypes: ["shielded_transfer"] });
const publicBatchAuditPage: Promise<ValidatedPrivacyScanPageV2> =
  publicClient.fetchAuditableBatchTransfers({
    eventTypes: ["batch_transfer"],
    validationState: createPrivacyScanValidationStateV2()
  });
const publicNullifierBatch: Promise<Map<string, boolean>> = publicClient.checkNullifiers(["00".repeat(32)]);
const publicReserveResult: Promise<{ invariant_holds: boolean }> = publicClient.fetchReserve("udemo");
const publicFetchJsonResult: Promise<{ events?: object[] }> = publicClient.fetchJson<{ events?: object[] }>("/clairveil/privacy/v1/events");
const publicNullifierJsonResult: Promise<{ used?: boolean }> = publicClient.fetchNullifierJson<{ used?: boolean }>("/clairveil/privacy/v1/nullifiers/00");
const cosmosFetchJsonResult: Promise<{ events?: object[] }> = cosmos.fetchJson<{ events?: object[] }>("/clairveil/privacy/v1/events", {
  failover: true,
  retry: false,
  endpoint: "http://127.0.0.1:1317",
  updateActiveEndpoint: false
});
const cosmosNullifierJsonResult: Promise<{ used?: boolean }> = cosmos.fetchNullifierJson<{ used?: boolean }>("/clairveil/privacy/v1/nullifiers/00");
const cosmosScanEventLookup: Promise<object> = cosmos.findPrivacyEventByTxHash("aa", {
  afterSequence: 7,
  scanSource: "scan_events",
  maxPages: 3
});
const cosmosUserDisclosureLookup: Promise<DisclosureReport> = cosmos.decodeUserDisclosure({
  txHash: "aa",
  afterSequence: 7,
  scanSource: "scan_events",
  assetDenom: "udemo"
});
const cosmosSelfViewDisclosureLookup: Promise<DisclosureReport> = cosmos.decodeSelfViewDisclosure({
  tx_hash: "aa",
  after_sequence: 7,
  scan_source: "scan_events",
  asset_denom: "udemo"
});
const cosmosAuditDisclosureLookup: Promise<DisclosureReport> = cosmos.decodeAuditDisclosure({
  tx_hash: "aa",
  disclosure_privkey_hex: "01".repeat(32),
  after_sequence: 7,
  scan_source: "scan_events",
  assetDenom: "udemo"
});
const batchScanDisclosureOutput = {} as BatchPrivacyScanDisclosureOutputV2;
const batchUserDisclosureReport: DisclosureReport = decodeBatchUserDisclosureFromScanOutput(batchScanDisclosureOutput, {
  disclosureScalar: 1n,
  disclosurePubKeyHex: "01".repeat(32),
  assetDenom: "udemo"
});
const batchSelfViewDisclosureReport: DisclosureReport = decodeBatchSelfViewDisclosureFromScanOutput(batchScanDisclosureOutput, {
  disclosureScalar: 1n,
  assetDenom: "udemo"
});
const batchAuditDisclosureReport: DisclosureReport = decodeBatchAuditDisclosureFromScanOutput(batchScanDisclosureOutput, {
  disclosureScalar: 1n,
  assetDenom: "udemo"
});
const cosmosBatchUserDisclosureLookup: Promise<DisclosureReport> = cosmos.decodeBatchUserDisclosure({
  output: batchScanDisclosureOutput,
  disclosureScalar: 1n,
  disclosurePubKeyHex: "01".repeat(32)
});
const cosmosBatchSelfViewDisclosureLookup: Promise<DisclosureReport> = cosmos.decodeBatchSelfViewDisclosure({
  scanOutput: batchScanDisclosureOutput,
  disclosureScalarHex: "01".repeat(32)
});
const cosmosBatchAuditDisclosureLookup: Promise<DisclosureReport> = cosmos.decodeBatchAuditDisclosure({
  output: batchScanDisclosureOutput,
  disclosurePrivKeyHex: "01".repeat(32)
});
void cosmosScanEventLookup;
void cosmosUserDisclosureLookup;
void cosmosSelfViewDisclosureLookup;
void cosmosAuditDisclosureLookup;
void batchUserDisclosureReport;
void batchSelfViewDisclosureReport;
void batchAuditDisclosureReport;
void cosmosBatchUserDisclosureLookup;
void cosmosBatchSelfViewDisclosureLookup;
void cosmosBatchAuditDisclosureLookup;
const dappClient = createClairveilBrowserDappClient({
  rpc: "http://127.0.0.1:26657",
  rest: "http://127.0.0.1:1317",
  chainId: "demo-1",
  accountPrefix: "demo",
  shieldedPrefix: "demos",
  denom: "udemo",
  queryTimeoutMs: 30000,
  restEndpoints: ["http://127.0.0.1:1317"],
  queryRetry: { retries: 2 },
  nullifierFailover: false,
  merklePathFailover: false,
  proverUrl: "http://127.0.0.1:8080"
});
const cosmosProfileDappClient = createClairveilBrowserDappClient({
  profile: {
    id: "demo-cosmos",
    label: "Demo Cosmos",
    chainName: "Demo Cosmos",
    transport: "cosmos",
    wallet: "keplr",
    rpc: "http://127.0.0.1:26657",
    rest: "http://127.0.0.1:1317",
    chainId: "demo-cosmos-1",
    accountPrefix: "demo",
    shieldedPrefix: "demos",
    denom: "udemo",
    displayDenom: "DEMO",
    coinDecimals: 6,
    proverUrl: "http://127.0.0.1:8080",
    keplrCoinType: 118,
    gasPriceStep: { low: 0.01, average: 0.025, high: 0.04 },
    keplrChainInfo: {
      chainId: "demo-cosmos-1",
      chainName: "Demo Cosmos",
      rpc: "http://127.0.0.1:26657",
      rest: "http://127.0.0.1:1317",
      bip44: { coinType: 118 },
      bech32Config: {
        bech32PrefixAccAddr: "demo",
        bech32PrefixAccPub: "demopub",
        bech32PrefixValAddr: "demovaloper",
        bech32PrefixValPub: "demovaloperpub",
        bech32PrefixConsAddr: "demovalcons",
        bech32PrefixConsPub: "demovalconspub"
      },
      currencies: [{ coinDenom: "DEMO", coinMinimalDenom: "udemo", coinDecimals: 6 }],
      feeCurrencies: [{
        coinDenom: "DEMO",
        coinMinimalDenom: "udemo",
        coinDecimals: 6,
        gasPriceStep: { low: 0.01, average: 0.025, high: 0.04 }
      }],
      stakeCurrency: { coinDenom: "DEMO", coinMinimalDenom: "udemo", coinDecimals: 6 },
      features: []
    }
  }
});
const evmProfileDappClient = createClairveilBrowserDappClient({
  profile: {
    id: "demo-evm",
    label: "Demo EVM",
    chainName: "Demo EVM",
    transport: "evm",
    wallet: "metamask",
    chainId: "demo-evm-1",
    rpc: "http://127.0.0.1:26657",
    accountPrefix: "demo",
    shieldedPrefix: "demos",
    denom: "udemo",
    displayDenom: "DEMO",
    coinDecimals: 6,
    proverUrl: "http://127.0.0.1:8080",
    rest: "http://127.0.0.1:1317",
    restEndpoints: ["http://127.0.0.1:1317"],
    evmRpc: "http://127.0.0.1:8545",
    evmChainId: "0x539",
    evmChainName: "Demo EVM",
    evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900",
    evmDepositMode: "payable-exact-value",
    evmNativeDenom: "udemo",
    evmGasLimit: "0x989680",
    evmSendGasLimit: "0x5208"
  }
});
const customEvmContractAdapter = createEvmContractAdapter({
  contractAddress: "0x0000000000000000000000000000000000000900",
  verifyPrivacyReceipt: ({ operation }) => ({
    verified: true,
    operation,
    event: "CustomPrivacyOperation"
  })
});
evmPrivacyPrecompileAbi satisfies NonNullable<typeof customEvmContractAdapter.abi>;
createClairveilBrowserDappClient({
  profile: {
    id: "demo-custom-evm",
    label: "Demo Custom EVM",
    chainName: "Demo Custom EVM",
    transport: "evm",
    wallet: "metamask",
    chainId: "demo-custom-evm-1",
    rpc: "http://127.0.0.1:26657",
    accountPrefix: "demo",
    shieldedPrefix: "demos",
    denom: "udemo",
    displayDenom: "DEMO",
    coinDecimals: 6,
    proverUrl: "http://127.0.0.1:8080",
    rest: "http://127.0.0.1:1317",
    evmRpc: "http://127.0.0.1:8545",
    evmChainId: "0x539",
    evmChainName: "Demo Custom EVM",
    evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900",
    evmNativeDenom: "udemo",
    evmGasLimit: "0x989680",
    evmSendGasLimit: "0x5208"
  },
  evmContractAdapter: customEvmContractAdapter
});
const webConfigRejectsRuntimeAdapter: ClairveilWebClientConfig = {
  schemaVersion: "clairveil-web-client-config-v1",
  activeChainProfileId: "none",
  chainProfiles: [],
  // @ts-expect-error Runtime adapters contain functions and are not web-client JSON config.
  evmContractAdapter: customEvmContractAdapter
};
void webConfigRejectsRuntimeAdapter;
const typedEvmReceipt = evmProfileDappClient.evmJsonRpc<{ blockNumber: string } | null>(
  "eth_getTransactionReceipt",
  ["0x".padEnd(66, "0")]
);
const typedEvmBroadcast = evmProfileDappClient.sendEvmTransaction({
  wallet: {
    getChainId: async () => "0x539",
    sendTransaction: async () => "0x".padEnd(66, "0")
  },
  transaction: {
    to: "0x0000000000000000000000000000000000000900",
    data: "0x1234",
    gas: "0x5208",
    chainId: "0x539"
  }
});
const typedBrowserCircuitConfig = evmProfileDappClient.assertCircuitConfig();
const typedBrowserTransferConfig = evmProfileDappClient.assertTransferProtocolConfig("uclair");
const typedBrowserAsset = evmProfileDappClient.queryAssetByDenom("uclair");
const typedBrowserTree = evmProfileDappClient.fetchTreeState();
void typedEvmReceipt;
void typedEvmBroadcast;
void typedBrowserCircuitConfig;
void typedBrowserTransferConfig;
void typedBrowserAsset;
void typedBrowserTree;
const evmDirectDappClient = new ClairveilBrowserDappClient({
  profile: {
    id: "demo-evm-direct",
    label: "Demo EVM Direct",
    chainName: "Demo EVM Direct",
    transport: "evm",
    wallet: "metamask",
    chainId: "demo-evm-direct-1",
    rpc: "http://127.0.0.1:26657",
    accountPrefix: "demo",
    shieldedPrefix: "demos",
    denom: "udemo",
    displayDenom: "DEMO",
    coinDecimals: 6,
    proverUrl: "http://127.0.0.1:8080",
    rest: "http://127.0.0.1:1317",
    evmRpc: "http://127.0.0.1:8545",
    evmChainId: "0x540",
    evmChainName: "Demo EVM Direct",
    evmPrivacyPrecompileAddress: "0x0000000000000000000000000000000000000900",
    evmDepositMode: "payable-exact-value",
    evmNativeDenom: "udemo",
    evmGasLimit: "0x989680",
    evmSendGasLimit: "0x5208"
  }
});
createClairveilBrowserDappClient({
  profile: {
    // @ts-expect-error profile transport rejects unsupported values.
    transport: "evmm"
  }
});
const walletIdentity = {
  address: "demo1example",
  pubKeyHex: "02".padEnd(66, "0"),
  signatureBase64: "AQID"
};
const reservationManager = createNoteReservationManager({
  store: new MemoryReservationStore(),
  ownerKeyId: "demo-1:demo1example",
  indexKey: rootSeed
});
const batchSafetyBindings = {
  reservationManager,
  onPreparedPayload() {},
  onPreparedProof() {}
};
// @ts-expect-error reservation metadata is JSON-only and cannot persist bigint values.
reservationManager.reserveNotes({ metadata: { requestedAmount: 5n } });
// @ts-expect-error reservation managers require one owner identity alias.
createNoteReservationManager({
  store: new MemoryReservationStore(),
  indexKey: rootSeed
});
const reservationStoreForReplacementType = new MemoryReservationStore();
// @ts-expect-error Raw lifecycle replacement is not a public production API.
reservationStoreForReplacementType.unsafeReplaceState({ version: 1, reservations: [] });
// @ts-expect-error Per-record replacement cannot bypass manager/CAS invariants.
reservationStoreForReplacementType.unsafeReplaceReservation({ reservation_id: "reservation-id" });
const rootReservationManager = createRootNoteReservationManager({
  store: new MemoryReservationStore(),
  ownerKeyId: "demo-1:demo1example",
  indexKey: rootSeed
});
const expectedRecipientHash: string = hashRecipient(shielded);
const customRecipientHash: string = hashRecipient(shielded, { shieldedPrefix: "demos" });
void customRecipientHash;
const expectedAmountHash: string = hashAmount("uclair", 42n);
const incompleteBrowserOperationEvidence: BrowserDirectOperationEvidenceHashes = {
  expectedRecipientHash: "recipient-hash"
};
const incompleteCosmosOperationEvidence: CosmosDirectOperationEvidenceHashes = {
  expected_amount_hash: "amount-hash"
};
// @ts-expect-error batch operation evidence is none-or-complete; recipient hashes require amount hashes.
const incompleteBatchOperationEvidence: BatchOperationEvidenceHashes = {
  expectedRecipientHash: "recipient-hash"
};
void incompleteBrowserOperationEvidence;
void incompleteCosmosOperationEvidence;
void incompleteBatchOperationEvidence;
const unsafeReservationManager = createNoteReservationManager({
  store: new MemoryReservationStore(),
  ownerKeyId: "demo-1:demo1example",
  unsafeAllowPublicIndexKey: true
});
// @ts-expect-error reservation managers require an explicit persistence choice.
createNoteReservationManager({
  ownerKeyId: "demo-1:demo1example",
  indexKey: "private-index-key"
});
// @ts-expect-error reservation managers require indexKey unless unsafeAllowPublicIndexKey is true.
createNoteReservationManager({
  store: new MemoryReservationStore(),
  ownerKeyId: "demo-1:demo1example"
});
const availableNotes = reservationManager.filterAvailableNotes([]);
const rootAvailableNotes = rootReservationManager.filterAvailableNotes([]);
const unsafeAvailableNotes = unsafeReservationManager.filterAvailableNotes([]);
const heartbeatIntervalMs: number = reservationHeartbeatIntervalMs({
  leaseDurationMs: 1000,
  leaseUntil: "2026-01-02T03:04:06.000Z"
});
const renewedReservations = reservationManager.renewLease([], {
  leaseToken: "lease",
  leaseDurationMs: 60000
});
const proofReadyReservations = reservationManager.markProofReady([], {
  leaseToken: "lease",
  payloadHash: "payload-hash",
  expectedOutputCommitment: "output-commitment",
  expectedDisclosureDigest: "audit-disclosure-digest",
  expectedRecipientHash: "recipient-hash",
  expectedAmountHash: "amount-hash",
  expectedAmount: "100",
  expectedDenom: "udemo",
  batchItemIndex: 0,
  batchItemIndexKnown: true,
  operationSuccessEvidenceRequired: true
});
const attemptingReservations = reservationManager.markBroadcastAttempting([], {
  leaseToken: "lease",
  reason: "cosmos_broadcast_tx_sync"
});
const rejectedReservations = reservationManager.markBroadcastRejected([], {
  leaseToken: "lease",
  providerCode: 4001,
  rpcInvoked: false,
  walletRejectedBeforeBroadcast: true,
  error: "User rejected the request"
});
const checkTxUnknownReservations = reservationManager.markUnknown([], {
  leaseToken: "lease",
  txHash: "ab".repeat(32),
  providerCode: 32,
  providerCodespace: "sdk",
  rpcInvoked: true,
  checkTxRejected: true
});
reservationManager.markBroadcastRejected([], {
  leaseToken: "lease",
  providerCode: 32,
  // @ts-expect-error CheckTx crossed the RPC boundary and must become Unknown first.
  rpcInvoked: true
});
const failedBroadcastReservations = reservationManager.markBroadcastFailed([], {
  txHashChecked: "ab".repeat(32),
  checkedHeight: 10,
  nullifierUnspentConfirmed: true,
  txAbsentOrFailedConfirmed: true
});
const failedBroadcastReservationsSnake = reservationManager.markBroadcastFailed([], {
  tx_hash_checked: "ab".repeat(32),
  checked_height: 10,
  nullifier_unspent_confirmed: true,
  tx_absent_or_failed_confirmed: true
});
const relayTransactionEvidence: ReservationRelayTransactionEvidence = {
  operationId: "relay-operation",
  payloadHash: "ab".repeat(32),
  txHash: "CD".repeat(32),
  checkedHeight: 10,
  transactionIncludedConfirmed: true,
  payloadHashMatched: true
};
const relaySubmittedReservations = reservationManager.recordRelayTransactionEvidence(relayTransactionEvidence);
reservationManager.recordRelayTransactionEvidence({
  ...relayTransactionEvidence,
  // @ts-expect-error inclusion evidence must be the literal true value.
  transactionIncludedConfirmed: false
});
const submittedReservations = reservationManager.markSubmitted([], {
  leaseToken: "lease",
  txBytesHash: "ab".repeat(32)
});
const submittedAliasReservations = reservationManager.markSubmitted([], {
  leaseToken: "lease",
  submitted_tx_hash: "TX-ALIAS"
});
// @ts-expect-error markSubmitted requires txHash or txBytesHash; signDocHash alone can exist before broadcast.
reservationManager.markSubmitted([], {
  leaseToken: "lease",
  signDocHash: "sign-doc-only"
});
const unknownReservations = reservationManager.markUnknown([], {
  leaseToken: "lease",
  txBytesHash: "tx-bytes-broadcast-attempt",
  signDocHash: "supplemental-sign-doc"
});
const unknownAliasReservations = reservationManager.markUnknown([], {
  leaseToken: "lease",
  submitted_tx_hash: "TX-UNKNOWN-ALIAS"
});
// @ts-expect-error markUnknown requires txHash or txBytesHash evidence.
reservationManager.markUnknown([], {
  leaseToken: "lease",
  signDocHash: "sign-doc-only"
});
const replanReservations = reservationManager.markReplanRequired([], {
  txHash: "aa".repeat(32),
  nullifierUnspentConfirmed: true,
  txAbsentOrFailedConfirmed: true,
  checkedHeight: 123,
  txHashChecked: "aa".repeat(32),
  error: "receipt failed"
});
const expiredProofReadyRecovery = reservationManager.recoverExpiredProofReadyBroadcastFailure({
  operationId: "operation-after-restart",
  txHashChecked: "aa".repeat(32),
  txBytesHash: "ab".repeat(32),
  signDocHash: "ac".repeat(32),
  checkedHeight: 124,
  executionFailedConfirmed: true,
  inputNullifiers: ["bb".repeat(32)],
  checkNullifiers: async nullifiers => new Map(nullifiers.map(value => [value, false]))
});
const manualReviewResolution = reservationManager.resolveManualReview([], {
  target: "ReplanRequired",
  operatorId: "ops@example.test",
  approvalReference: "case-421"
});
const depositInput: PrepareDepositInput = {
  ...walletIdentity,
  amount: "1udemo",
  proofHex: "ab",
  gasLimit: 2500000,
  feeAmount: [{ denom: "udemo", amount: "1250" }]
};
const browserBankSendSignDoc: Promise<SignDocBase64> = dappClient.buildBankSendSignDoc({
  from: "demo1sender",
  pubKeyHex: "02".repeat(33),
  to: "demo1recipient",
  amount: "1udemo",
  gasLimit: 200000,
  gas_limit: 200000,
  feeAmount: [{ denom: "udemo", amount: "5" }],
  fee_amount: [{ denom: "udemo", amount: "5" }]
});
const transferInput: PrepareCosmosTransferInput = {
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demos1recipient",
  chainNowUnix: 4102444800,
  privacyPolicy: "all-private",
  disclosureMode: "none",
  expectedRecipientHash: "recipient-hash",
  expectedAmountHash: "amount-hash",
  feeAmount: [{ denom: "udemo", amount: "200000" }],
  scan: {
    after: { height: 0, globalSequence: 0, outputIndex: 0 },
    limit: 200,
    maxPages: 1000
  },
  reservationManager
};
// @ts-expect-error Executable transfer preparation requires authoritative chain time.
const missingTransferChainTime: PrepareCosmosTransferInput = {
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demos1recipient"
};
void missingTransferChainTime;
// @ts-expect-error Cosmos transfer evidence requires both recipient and amount hashes.
const invalidCosmosTransferEvidence: PrepareCosmosTransferInput = {
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demos1recipient",
  expectedRecipientHash: "recipient-hash"
};
const invalidEvmTransferEvidence: PrepareEvmTransferInput = {
  ...walletIdentity,
  walletType: "evm",
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demos1recipient",
  chainNowUnix: 4102444800,
  expectedAmountHash: "amount-hash"
};
const invalidDefaultEvmTransferEvidence: PrepareDefaultEvmProfileTransferInput = {
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demos1recipient",
  chainNowUnix: 4102444800,
  expectedRecipientHash: "recipient-hash"
};
const withdrawInput: PrepareCosmosWithdrawInput = {
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demo1recipient",
  fee_amount: [{ denom: "udemo", amount: "125000" }],
  scan: {
    after: { height: 0, globalSequence: 0, outputIndex: 0 },
    limit: 200,
    maxPages: 1000
  },
  reservationManager
};
const relayWithdrawInput: PrepareRelayWithdrawInput = {
  ...withdrawInput,
  expiresAtUnix: 4102448400,
  chainNowUnix: 4102444800
};
const cosmosRelayWithdrawInput: PrepareCosmosRelayWithdrawInput = {
  ...withdrawInput,
  expiresAtUnix: 4102448400,
  chain_now_unix: 4102444800
};
// @ts-expect-error Cosmos relay preparation requires authoritative chain time.
const missingCosmosRelayChainTime: PrepareCosmosRelayWithdrawInput = {
  ...withdrawInput,
  expiresAtUnix: 4102448400
};
void missingCosmosRelayChainTime;
const scanInput: ScanWalletNotesInput = {
  ...walletIdentity,
  limit: 50,
  maxPages: 3,
  after: { height: 12, globalSequence: 0, outputIndex: 0 },
  page: 2,
  eventTypes: [],
  includeFoundNotes: true
};
const legacyEventCursorForTypedScan: ScanWalletNotesInput = {
  ...walletIdentity,
  // @ts-expect-error typed wallet scans require the full three-component after cursor.
  afterHeight: 12,
  // @ts-expect-error typed wallet scans require the full three-component after cursor.
  afterSequence: 13
};
void legacyEventCursorForTypedScan;
const filteredWalletScanInput: ScanWalletNotesInput = {
  ...walletIdentity,
  // @ts-expect-error high-level wallet scans never filter the typed projection.
  eventTypes: ["deposit"]
};
void filteredWalletScanInput;
// @ts-expect-error walletType rejects misspellings.
const invalidWalletType: PrepareDepositInput = { ...walletIdentity, walletType: "evmm", amount: "1udemo" };
// A Cosmos profile can acquire its proof from proverUrl + /v1/prover/deposit.
const cosmosDepositUsingConfiguredProver: PrepareDepositInput = { ...walletIdentity, amount: "1udemo" };
void cosmosDepositUsingConfiguredProver;
const evmCompatibleDepositInput: PrepareDepositInput = {
  ...walletIdentity,
  walletType: "evm",
  evmWallet: evmPreparationWallet,
  amount: "1udemo"
};
const evmProfileDepositInput: PrepareDepositInput<"evm"> = {
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo"
};
const depositResult: Promise<PreparedCosmosDeposit> = dappClient.prepareDeposit(depositInput);
const canonicalProviderDepositResult: Promise<PreparedCosmosDeposit> = dappClient.prepareDeposit({
  ...walletIdentity,
  amount: "1udemo",
  depositProofProvider: request => {
    const commitment: string = request.payload.note_commitment_hex;
    // @ts-expect-error Per-call Cosmos providers receive only the canonical request.
    request.material;
    void commitment;
    return canonicalCosmosDepositProofResponse(request);
  }
});
void canonicalProviderDepositResult;
const evmProfileDepositResult: Promise<PreparedEvmDeposit> = evmProfileDappClient.prepareDeposit(evmProfileDepositInput);
const evmProfileInlineDepositResult: Promise<PreparedEvmDeposit> = evmProfileDappClient.prepareDeposit({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo"
});
const evmProfileInlineDepositWithProofResult: Promise<PreparedEvmDeposit> = evmProfileDappClient.prepareDeposit({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  proofHex: "ab"
});
const evmDirectInlineDepositResult: Promise<PreparedEvmDeposit> = evmDirectDappClient.prepareDeposit({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo"
});
evmProfileDepositResult.then(result => {
  const encryptedNoteHex: string = result.prepared.encryptedNoteHex;
  void encryptedNoteHex;
});
evmProfileDappClient.prepareDeposit({
  ...walletIdentity,
  // @ts-expect-error An EVM profile cannot prepare a Cosmos deposit payload.
  walletType: "cosmos",
  amount: "1udemo",
  proofHex: "ab"
});
cosmosProfileDappClient.prepareDeposit({
  ...walletIdentity,
  // @ts-expect-error A Cosmos profile cannot prepare an EVM deposit payload.
  walletType: "evm",
  evmWallet: evmPreparationWallet,
  amount: "1udemo"
});
const depositUnionResult: Promise<PreparedDeposit> = dappClient.prepareDeposit(depositInput);
const cosmosTransferResult: Promise<PreparedCosmosTransfer> = dappClient.prepareTransfer(transferInput);
const cosmosInlineTransferResult: Promise<PreparedCosmosTransfer> = dappClient.prepareTransfer({
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demos1recipient",
  chainNowUnix: 4102444800
});
const evmProfileTransferResult: Promise<PreparedEvmTransfer> = evmProfileDappClient.prepareTransfer({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demos1recipient",
  chainNowUnix: 4102444800
});
const evmDirectTransferResult: Promise<PreparedEvmTransfer> = evmDirectDappClient.prepareTransfer({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demos1recipient",
  chainNowUnix: 4102444800
});
evmDirectTransferResult.then(result => {
  const txBytesHash: string = result.txBytesHash;
  void txBytesHash;
});
const evmWaitResult = evmProfileDappClient.waitForEvmTransaction(`0x${"ab".repeat(32)}`, {
  privacyTransaction: {
    to: "0x0000000000000000000000000000000000000900",
    data: "0x1234",
    value: "0x0",
    chainId: "0x539"
  },
  sender: "0x1111111111111111111111111111111111111111"
});
evmWaitResult.then(result => {
  const verified: boolean = result.evmTransactionVerified &&
    result.evmPrivacyReceiptVerified &&
    result.evmFinalityVerified;
  const finality: EvmFinalityEvidence | null = result.finality;
  void verified;
  void finality;
});
// @ts-expect-error EVM confirmation requires the original prepared request and sender.
evmProfileDappClient.waitForEvmTransaction(`0x${"ab".repeat(32)}`);
const transferResult: Promise<PreparedTransfer> = dappClient.prepareTransfer(transferInput);
const transferBatchInput: PrepareCosmosTransferBatchInput = {
  ...walletIdentity,
  ...batchSafetyBindings,
  amounts: ["1udemo", "2udemo"],
  recipient: "demos1recipient",
  feeAmount: [{ denom: "udemo", amount: "7" }],
  fee_amount: [{ denom: "udemo", amount: "7" }],
  expectedRecipientHash: "recipient-hash",
  expectedAmountHashes: ["amount-hash-0", "amount-hash-1"]
};
// @ts-expect-error Cosmos batch evidence requires recipient and amount hash inputs together.
const invalidCosmosBatchEvidence: PrepareCosmosTransferBatchInput = {
  ...walletIdentity,
  ...batchSafetyBindings,
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  expectedRecipientHash: "recipient-hash"
};
const cosmosTransferBatchResult: Promise<PreparedCosmosTransferBatch> = dappClient.prepareTransferBatch(transferBatchInput);
const mixedCosmosTransferBatchResult: Promise<PreparedCosmosTransferBatch> = dappClient.prepareTransferBatch({
  ...walletIdentity,
  ...batchSafetyBindings,
  payments: [
    {
      itemId: "payment-a",
      amount: "1udemo",
      recipient: "demos1recipient-a",
      userPrivacyPolicy: "all-private",
      userDisclosureMode: "none"
    },
    {
      itemId: "payment-b",
      amount: "2udemo",
      recipient: "demos1recipient-b",
      userPrivacyPolicy: "amount",
      userDisclosureMode: "recipient-encrypted",
      userDisclosureTargetPubKeyHex: "01".repeat(32)
    }
  ],
  outputMode: "exact32",
  audit_disclosure_target_pubkey_hex: "02".repeat(32),
  onPreparedPayload(payload, context) {
    const payloadHash: string = payload.payload_hash;
    const operationID: string = context.operationId;
    void payloadHash;
    void operationID;
  },
  onPreparedProof(proof, context) {
    const requestHash: string = proof.request_payload_hash;
    const operationID: string = context.operationId;
    void requestHash;
    void operationID;
  }
});
const explicitCosmosTransferBatchInput: PrepareExplicitCosmosTransferBatchInput = {
  ...walletIdentity,
  ...batchSafetyBindings,
  walletType: "cosmos",
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  expected_recipient_hash: "recipient-hash",
  expected_amount_hashes: ["amount-hash-0"]
};
// @ts-expect-error Explicit Cosmos batch evidence requires recipient and amount hashes together.
const invalidExplicitCosmosBatchEvidence: PrepareExplicitCosmosTransferBatchInput = {
  ...walletIdentity,
  ...batchSafetyBindings,
  walletType: "cosmos",
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  expectedAmountHashes: ["amount-hash-0"]
};
// @ts-expect-error EVM profiles never permit Cosmos one-proof batch transfer.
evmProfileDappClient.prepareTransferBatch(explicitCosmosTransferBatchInput);
const evmTransferBatchInput: PrepareEvmTransferBatchInput = {
  ...walletIdentity,
  ...batchSafetyBindings,
  walletType: "evm",
  evmWallet: evmPreparationWallet,
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  inputCommitmentHexes: ["01".repeat(32)]
};
const evmTransferBatchResult: Promise<PreparedEvmTransferBatch> = evmProfileDappClient.prepareTransferBatch(evmTransferBatchInput);
// @ts-expect-error EVM batch preparation requires the connected EVM wallet binding.
evmProfileDappClient.prepareTransferBatch({
  ...walletIdentity,
  ...batchSafetyBindings,
  amounts: ["1udemo"],
  recipient: "demos1recipient"
});
const cosmosWithdrawResult: Promise<PreparedCosmosWithdraw> = dappClient.prepareWithdraw(withdrawInput);
const cosmosInlineWithdrawResult: Promise<PreparedCosmosWithdraw> = dappClient.prepareWithdraw({
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demo1recipient"
});
const evmProfileWithdrawResult: Promise<PreparedEvmWithdraw> = evmProfileDappClient.prepareWithdraw({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demo1recipient"
});
const evmDirectWithdrawResult: Promise<PreparedEvmWithdraw> = evmDirectDappClient.prepareWithdraw({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demo1recipient"
});
evmDirectWithdrawResult.then(result => {
  const txBytesHash: string = result.txBytesHash;
  void txBytesHash;
});
const withdrawResult: Promise<PreparedWithdraw> = dappClient.prepareWithdraw(withdrawInput);
const cosmosWithdrawPayload: Promise<PreparedWithdrawPayload> = cosmosWithdrawResult.then(result => result.payload);
const cosmosWithdrawMessage: Promise<WithdrawMessage> = cosmosWithdrawResult.then(result => result.message);
const evmWithdrawPayload: Promise<PreparedWithdrawPayload> = evmDirectWithdrawResult.then(result => result.payload);
void cosmosWithdrawPayload;
void cosmosWithdrawMessage;
void evmWithdrawPayload;
const cosmosRelayWithdrawResult: Promise<PreparedCosmosRelayWithdraw> = dappClient.prepareRelayWithdraw(cosmosRelayWithdrawInput);
const snakeTimeRelayWithdrawResult: Promise<PreparedCosmosRelayWithdraw> = dappClient.prepareRelayWithdraw({
  ...walletIdentity,
  amount: "1udemo",
  recipient: "demo1recipient",
  chain_now_unix: 4102444800
});
void snakeTimeRelayWithdrawResult;
const evmProfileRelayWithdrawResult: Promise<PreparedEvmRelayWithdraw> = evmProfileDappClient.prepareRelayWithdraw({
  ...walletIdentity,
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demo1recipient",
  chainNowUnix: 4102444800,
  transactionOptions: { value: "0x0" }
});
const evmDirectRelayWithdrawInput: PrepareEvmRelayWithdrawInput = {
  ...walletIdentity,
  walletType: "evm",
  evmWallet: evmPreparationWallet,
  amount: "1udemo",
  recipient: "demo1recipient",
  chain_now_unix: 4102444800,
  transaction_options: { value: "0x0" }
};
const evmDirectRelayWithdrawResult: Promise<PreparedEvmRelayWithdraw> = evmDirectDappClient.prepareRelayWithdraw(evmDirectRelayWithdrawInput);
const relayWithdrawResult: Promise<PreparedRelayWithdraw> = dappClient.prepareRelayWithdraw(relayWithdrawInput);
const transferReservation: ReservationBatch | null | undefined = (null as unknown as PreparedTransfer).reservation;
const transferPreparedReservation: ReservationBatch | null | undefined = (null as unknown as PreparedTransfer).prepared.reservation;
const withdrawPreparedReservation: ReservationBatch | null | undefined = (null as unknown as PreparedWithdraw).prepared.reservation;
const reservationNotesResult: Promise<object[]> = availableNotes;
const scanResult: Promise<ScanWalletNotesResult> = dappClient.scanWalletNotes(scanInput);
const nullifierResult: Promise<object & { used?: boolean }> = dappClient.checkNullifier("00".repeat(32));
const nullifierBatchResult: Promise<Map<string, boolean>> = dappClient.checkNullifiers(["00".repeat(32)]);
const dappReserveResult: Promise<ReserveResponse> = dappClient.fetchReserve("udemo");
const auditDisclosureInput: DecodeAuditDisclosureInput = {
  txHash: "aa",
  disclosurePrivKeyHex: "01".repeat(32),
  assetDenom: "udemo"
};
const auditDisclosureResult: Promise<DisclosureReport> = dappClient.decodeAuditDisclosure(auditDisclosureInput);
const selfViewDisclosureInput: DecodeSelfViewDisclosureInput = {
  txHash: "aa",
  disclosureScalarHex: "01".repeat(32),
  asset_denom: "udemo"
};
const selfViewDisclosureResult: Promise<DisclosureReport> = dappClient.decodeSelfViewDisclosure(selfViewDisclosureInput);
const batchPlan = planTransferBatchNotes({ notes: [], amounts: ["1udemo"], denom: "udemo" });
const batchPlanReady: boolean = batchPlan.canBuildTx;
const conformanceResult = runClairveilConformanceFixtures({
  fixtureNames: ["privacy_wallet_golden_vectors.json"]
});
declare const reservationContractInput: unknown;
const reservationContract: NoteReservationContractV3 =
  validateNoteReservationContractV3(reservationContractInput);
const reservationContractVersion: 3 = noteReservationContractVersionV3;
const cosmosReserveResult: Promise<ReserveResponse> = cosmos.fetchReserve("udemo");
const cosmosTxRawCheckpoint = cosmos.signDirect({
  wallet: {
    async signDirect(signDoc) {
      return { signed: signDoc, signature: { signature: "AQ==" } };
    }
  },
  signDoc: {
    chainId: "demo-1",
    bodyBytes: "",
    authInfoBytes: "",
    accountNumber: "0"
  }
});
cosmosTxRawCheckpoint.then(checkpoint => {
  const exactTxRawBytes: Uint8Array = checkpoint.txRawBytes;
  const exactTxRawHash: string = checkpoint.txBytesHash;
  const exactCosmosTxHash: string = checkpoint.txHash;
  cosmos.broadcastTxRawBytes(exactTxRawBytes);
  void exactTxRawHash;
});
const cosmosPreparedTransfer = null as unknown as CosmosPreparedTransfer;
const cosmosPreparedTransferPlanAction: string = cosmosPreparedTransfer.prepared?.planAction ?? "";
// @ts-expect-error Cosmos prepared transfer summary does not expose built payload artifacts.
cosmosPreparedTransfer.prepared?.payload;
const cosmosPreparedTransferBatch = cosmos.prepareTransferBatch({
  material,
  amounts: ["1udemo", "2udemo"],
  recipient: "demos1recipient",
  feeAmount: [{ denom: "udemo", amount: "11" }],
  fee_amount: [{ denom: "udemo", amount: "11" }],
  proverAdapter: undefined as never,
  after: { height: 10, globalSequence: 11, outputIndex: 0 },
  inputCommitmentHexes: ["01".repeat(32)],
  expectedRecipientHash: "recipient-hash",
  expectedAmountHashes: ["amount-hash-0", "amount-hash-1"],
  reservationManager,
  onPreparedPayload() {},
  onPreparedProof() {}
});
cosmos.queryCommitmentPathsAtRoot({
  commitmentHexes: ["01".repeat(32)],
  rootHex: "02".repeat(32),
  // @ts-expect-error deterministic batch input selection is not a path-query option.
  inputCommitmentHexes: ["03".repeat(32)]
});
const checkpointedBatchPayload = undefined as unknown as PreparedBatchTransferPayload;
const finalizedCosmosBatch = cosmos.finalizePreparedBatchTransfer({
  payload: checkpointedBatchPayload,
  proof: undefined as never,
  signer: "demo1sender",
  pubKeyHex: "02".repeat(33),
  gasLimit: 25000000n,
  gas_limit: 25000000n,
  fee_amount: [{ denom: "udemo", amount: "250000" }],
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  operationId: "batch-operation-1",
  reservationManager,
  reservation: {} as ReservationBatch,
  chainNowUnix: 4102444800
});
const finalizedDappBatch: Promise<FinalizedCosmosPreparedBatchTransfer> = dappClient.finalizePreparedBatchTransfer({
  payload: checkpointedBatchPayload,
  proof: undefined as never,
  address: "demo1sender",
  pubKeyHex: "02".repeat(33),
  gasLimit: 25000000,
  feeAmount: [{ denom: "udemo", amount: "250000" }],
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  operationId: "batch-operation-1",
  reservationManager,
  reservation: {} as ReservationBatch,
  chainNowUnix: 4102444800
});
void browserBankSendSignDoc;
const finalizedEvmBatch: Promise<FinalizedEvmPreparedBatchTransfer> = evmProfileDappClient.finalizePreparedBatchTransfer({
  payload: checkpointedBatchPayload,
  proof: undefined as never,
  address: "demo1sender",
  evmWallet: evmPreparationWallet,
  amounts: ["1udemo"],
  recipient: "demos1recipient",
  operationId: "batch-operation-1",
  reservationManager,
  reservation: {} as ReservationBatch,
  transactionOptions: { value: "0x0" }
});
finalizedEvmBatch.then(result => {
  const txBytesHash: string = result.txBytesHash;
  void txBytesHash;
});
finalizedEvmBatch.then(result => {
  const transaction = result.transaction;
  const authorization = result.authorization;
  void transaction;
  void authorization;
});
const resumedCosmosBatch = cosmos.provePreparedBatchTransfer({
  payload: checkpointedBatchPayload,
  proverAdapter: batchOnlyAsyncProver,
  creator: "demo1sender",
  operationId: "batch-operation-1",
  reservationBatch: {} as ReservationBatch,
  chainNowUnix: 4102444800,
  onPreparedProof(_proof, context) {
    const operationID: string = context.operationId;
    const reservation: ReservationBatch | null = context.reservation;
    void operationID;
    void reservation;
  }
});
// @ts-expect-error proof-stage recovery must preserve operation/reservation context and durably checkpoint the proof.
cosmos.provePreparedBatchTransfer({
  payload: checkpointedBatchPayload,
  proverAdapter: batchOnlyAsyncProver
});
cosmos.prepareTransfer({
  material,
  amount: "1udemo",
  recipient: "demos1recipient",
  proverAdapter: undefined as never,
  chainNowUnix: 4102444800,
  gas_limit: 8000000,
  feeAmount: [{ denom: "udemo", amount: "200000" }],
  after: { height: 20, globalSequence: 21, outputIndex: 0 }
});
cosmos.prepareWithdraw({
  material,
  amount: "1udemo",
  recipient: "demo1recipient",
  proverAdapter: undefined as never,
  gas_limit: 5000000,
  fee_amount: [{ denom: "udemo", amount: "125000" }],
  after: { height: 30, globalSequence: 31, outputIndex: 0 }
});
cosmos.prepareWithdraw({
  material,
  amount: "1udemo",
  recipient: "demo1recipient",
  proverAdapter: undefined as never,
  chainNowUnix: 4102444800
}).then(result => {
  if (result.status === "ready") {
    const readyPayload: PreparedWithdrawPayload = result.payload;
    cosmos.signDirectAndBroadcast({
      wallet: prefixedHexRootSigner,
      signDoc: result.signDoc,
      relayPayload: readyPayload,
      getChainNowUnix: async () => 4102444800
    });
  } else {
    // @ts-expect-error Non-ready withdraw results do not expose a sign doc.
    const signDoc: SignDocBase64 = result.signDoc;
    void signDoc;
  }
});
cosmos.prepareRelayWithdraw({
  material,
  amount: "1udemo",
  recipient: "demo1recipient",
  proverAdapter: undefined as never,
  after: { height: 40, globalSequence: 41, outputIndex: 0 },
  expiresAtUnix: 4102448400,
  chainNowUnix: 4102444800
});
const cosmosPreparedTransferBatchReady: Promise<string> = cosmosPreparedTransferBatch.then(result => result.status);
const nativeSendTx = evmProfileDappClient.evmNativeSendTransaction({
  to: "0x1111111111111111111111111111111111111111",
  amount: "1udemo"
});
const relayBroadcastPayload = {} as PreparedWithdrawPayload;
const nativeSendResult: Promise<string> = createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(null, nativeSendTx);
const reservationBoundEvmSendResult: Promise<string> = createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(
  null,
  nativeSendTx,
  { reservationManager, reservation: {} as ReservationBatch }
);
const reservationBatchBoundEvmSendResult: Promise<string> = createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(
  null,
  nativeSendTx,
  { reservationManager, reservationBatch: {} as ReservationBatch }
);
const snakeReservationBatchBoundEvmSendResult: Promise<string> = createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(
  null,
  nativeSendTx,
  { reservation_manager: reservationManager, reservation_batch: {} as ReservationBatch }
);
createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(null, nativeSendTx, {
  relayPayload: relayBroadcastPayload,
  getChainNowUnix: async () => 4102444800
});
// @ts-expect-error relay EVM broadcasts require authoritative chain time at the submission boundary.
createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(null, nativeSendTx, { relayPayload: relayBroadcastPayload });
const cleanInitialReservation: InitialNoteReservationRecord = {
  reservation_id: "reservation-a",
  owner_key_id: "chain:demo1owner",
  nullifier_lookup_key: "lookup-a",
  note_id: "note-a"
};
void cleanInitialReservation;
const aliasedInitialReservation: InitialNoteReservationRecord = {
  reservationId: "reservation-b",
  ownerKeyId: "chain:demo1owner",
  nullifierLookupKey: "lookup-b"
};
void aliasedInitialReservation;
// @ts-expect-error initial records require reservation, owner, and lookup-key identity.
const incompleteInitialReservation: InitialNoteReservationRecord = { note_id: "note-a" };
void incompleteInitialReservation;
const forgedInitialReservation: InitialNoteReservationRecord = {
  reservation_id: "reservation-a",
  owner_key_id: "chain:demo1owner",
  nullifier_lookup_key: "lookup-a",
  // @ts-expect-error success evidence is written only during the managed ProofReady transition.
  expected_output_commitment: "forged"
};
void forgedInitialReservation;

const legacyFoundNote: FoundNote = {
  note: {
    receiverSpendPubKeyX: 1n,
    receiverSpendPubKeyY: 2n,
    receiverViewPubKeyX: 3n,
    receiverViewPubKeyY: 4n,
    amount: 5n,
    assetID: 7n,
    randomness: 8n,
    memo: ""
  },
  nullifier: "11".repeat(32),
  isSpent: false,
  txHash: "AABB",
  height: 1,
  sequence: 0
};
const preciseFoundNote: FoundNote = {
  ...legacyFoundNote,
  height: "9007199254740993",
  sequence: "9007199254740995"
};
const structuredNullifierStatusReader: NullifierStatusReader = async nullifiers =>
  new Map(nullifiers.map(nullifier => [nullifier, { used: false }]));
const synchronousNullifierStatusReader: NullifierStatusReader = nullifiers =>
  new Map(nullifiers.map(nullifier => [nullifier, { used: false }]));
const publicClientNullifierStatusReader: NullifierStatusReader = publicClient.checkNullifiers.bind(publicClient);
const cosmosClientNullifierStatusReader: NullifierStatusReader = cosmos.checkNullifiers.bind(cosmos);
const dappClientNullifierStatusReader: NullifierStatusReader = dappClient.checkNullifiers.bind(dappClient);
// @ts-expect-error A structured nullifier result must include a literal boolean status.
const missingNullifierUsageReader: NullifierStatusReader = async () => new Map([["00", {}]]);
// @ts-expect-error A status-row result must include a literal boolean status.
const missingStatusRowUsageReader: NullifierStatusReader = async nullifiers => ({ statuses: [{ nullifier: nullifiers[0] }] });
// @ts-expect-error Canonical and alias status fields cannot both be supplied.
const conflictingNullifierAliasReader: NullifierStatusReader = async nullifiers => new Map(nullifiers.map(nullifier => [nullifier, { used: false, Used: false }]));
scanNotes({
  rootSeed,
  checkNullifiers: async nullifiers =>
    new Map(nullifiers.map(nullifier => [nullifier, { Used: false }]))
});
scanNotes({
  rootSeed,
  checkNullifiers: nullifiers =>
    new Map(nullifiers.map(nullifier => [nullifier, { Used: false }]))
});
void structuredNullifierStatusReader;
void synchronousNullifierStatusReader;
void publicClientNullifierStatusReader;
void cosmosClientNullifierStatusReader;
void dappClientNullifierStatusReader;
void preciseFoundNote;
void missingNullifierUsageReader;
void missingStatusRowUsageReader;
void conflictingNullifierAliasReader;
planTransferBatchNotes({ notes: [legacyFoundNote], amounts: ["1udemo"] });
// @ts-expect-error reserved-note broadcasts require both manager and reservation batch.
createClairveilEvmClient({ contractAddress: testPrivacyContractAddress }).sendTransaction(null, nativeSendTx, { reservationManager });
const reservationBoundCosmosBroadcast = cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  {
    reservationManager,
    reservation: {} as ReservationBatch,
    beforeBroadcast(identity) {
      const signedTxHash: string = identity.txHash;
      const exactTxRawHash: string = identity.txBytesHash;
      const boundSignDocHash: string = identity.signDocHash;
      void signedTxHash;
      void exactTxRawHash;
      void boundSignDocHash;
    }
  }
);
const reservationBatchBoundCosmosBroadcast = cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  { reservationManager, reservationBatch: {} as ReservationBatch }
);
cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  {
    reservationManager,
    reservation: {} as ReservationBatch,
    // @ts-expect-error the final pre-broadcast fence must be synchronous.
    beforeBroadcast: async () => {}
  }
);
const reservationSnakeBatchBoundCosmosBroadcast = cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  { reservation_manager: reservationManager, reservation_batch: {} as ReservationBatch }
);
cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  { relayPayload: relayBroadcastPayload, getChainNowUnix: async () => 4102444800 }
);
cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  // @ts-expect-error relay Cosmos broadcasts require a fresh provider, not a captured timestamp.
  { relayPayload: relayBroadcastPayload, chainNowUnix: 4102444800 }
);
cosmos.buildRelayWithdrawMessageFromPayload({
  payload: relayBroadcastPayload,
  relayer: "demo1relayer",
  chainNowUnix: 4102444800
});
cosmos.createRelayWithdrawSignDoc({
  payload: relayBroadcastPayload,
  relayer: "demo1relayer",
  pubKeyHex: "02".padEnd(66, "0"),
  chain_now_unix: 4102444800
});
// @ts-expect-error Relay messages require the latest chain block time.
cosmos.buildRelayWithdrawMessageFromPayload({ payload: relayBroadcastPayload, relayer: "demo1relayer", nowUnix: 4102444800 });
cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  // @ts-expect-error relay Cosmos broadcasts require authoritative chain time at the submission boundary.
  { relayPayload: relayBroadcastPayload }
);
cosmos.broadcastSignedTx(
  { bodyBytes: "" as never, authInfoBytes: "" as never, signature: "" as never },
  // @ts-expect-error reserved-note broadcasts require both manager and reservation batch.
  { reservationManager }
);
const generatedMsgDepositWithExtension: GeneratedMsgDepositWithExtension = {
  creator: "demo1example",
  amount: "1udemo",
  noteCommitment: new Uint8Array(32),
  encryptedNote: new Uint8Array(),
  proof: new Uint8Array()
};
void generatedMsgDepositWithExtension;

async function browserDappTypeSmoke() {
  const cosmosDeposit = await depositResult;
  const cosmosDepositAmount: string = cosmosDeposit.prepared.amount;
  const cosmosDepositSignChain: string = cosmosDeposit.signDoc.chainId;
  void cosmosDepositAmount;
  void cosmosDepositSignChain;

  const evmDeposit = await evmProfileDepositResult;
  const evmDepositTo: string = evmDeposit.transaction.to;
  const evmDepositWithProof = await evmProfileInlineDepositWithProofResult;
  const evmDepositWithProofTo: string = evmDepositWithProof.transaction.to;
  void evmDepositTo;
  void evmDepositWithProofTo;

  const deposit = await depositUnionResult;
  const depositAmount: string = deposit.prepared.amount;
  if (deposit.transaction) {
    const depositTo: string = deposit.transaction.to;
    void depositTo;
  } else {
    const depositSignChain: string = deposit.signDoc.chainId;
    void depositSignChain;
  }

  const transfer = await transferResult;
  const transferStatus: string = transfer.plan.status;
  const transferRecipient: string = transfer.prepared.finalRecipient;

  const cosmosTransfer = await cosmosTransferResult;
  const cosmosTransferSignChain: string = cosmosTransfer.signDoc.chainId;
  const cosmosInlineTransfer = await cosmosInlineTransferResult;
  const cosmosInlineTransferSignChain: string = cosmosInlineTransfer.signDoc.chainId;
  const mixedBatch = await mixedCosmosTransferBatchResult;
  const batchEvidence: BatchTransferOperationEvidence | undefined =
    mixedBatch.prepared.operationEvidence;
  const batchOutputMode: "compact" | "exact32" = mixedBatch.prepared.outputMode;
  void batchEvidence;
  void batchOutputMode;
  const evmProfileTransfer = await evmProfileTransferResult;
  const evmProfileTransferTo: string = evmProfileTransfer.transaction.to;
  const evmDirectTransfer = await evmDirectTransferResult;
  const evmDirectTransferTo: string = evmDirectTransfer.transaction.to;

  const withdraw = await withdrawResult;
  const withdrawRecipient: string = withdraw.prepared.recipient;
  const withdrawExpiry: number = withdraw.prepared.expiresAtUnix;

  const cosmosWithdraw = await cosmosWithdrawResult;
  const cosmosWithdrawSignChain: string = cosmosWithdraw.signDoc.chainId;
  const cosmosInlineWithdraw = await cosmosInlineWithdrawResult;
  const cosmosInlineWithdrawSignChain: string = cosmosInlineWithdraw.signDoc.chainId;
  const evmProfileWithdraw = await evmProfileWithdrawResult;
  const evmProfileWithdrawTo: string = evmProfileWithdraw.transaction.to;
  const evmDirectWithdraw = await evmDirectWithdrawResult;
  const evmDirectWithdrawTo: string = evmDirectWithdraw.transaction.to;

  const relayWithdraw = await relayWithdrawResult;
  const relayWithdrawPayloadHash: string = relayWithdraw.payload.payload_hash;
  const evmRelayWithdraw = await evmProfileRelayWithdrawResult;
  const evmRelayWithdrawTo: string = evmRelayWithdraw.transaction.to;
  const evmRelayWithdrawRecipient: string | undefined = evmRelayWithdraw.prepared.message?.evmRecipient;
  const relaySignDocResult: Promise<PreparedRelayWithdrawSignDoc> = dappClient.createRelayWithdrawSignDoc({
    payload: relayWithdraw.payload,
    address: "demo1relayer",
    pubKeyHex: "02".padEnd(66, "0"),
    chainNowUnix: 4102444800
  });
  dappClient.buildRelayWithdrawMessageFromPayload({
    payload: relayWithdraw.payload,
    address: "demo1relayer",
    pubKeyHex: "02".padEnd(66, "0"),
    chain_now_unix: 4102444800
  });
  const relaySignDoc = await relaySignDocResult;
  const relaySigner: string = relaySignDoc.relayer;

  const scan = await scanResult;
  const spendableTotal: string = scan.summary.total_spendable;
  const nextScanAfterHeight: number | string | undefined = scan.nextScanOptions.after?.height;
  const nullifier = await nullifierResult;
  const nullifierUsed: boolean | undefined = nullifier.used;
  const dappReserve = await dappReserveResult;
  const dappReserveInvariant: boolean = dappReserve.invariant_holds;
  const cosmosReserve = await cosmosReserveResult;
  const cosmosReserveDenom: string = cosmosReserve.denom;
  const publicReserve = await publicReserveResult;
  const publicReserveInvariant: boolean = publicReserve.invariant_holds;
  const auditDisclosure = await auditDisclosureResult;
  const auditVerified: boolean = auditDisclosure.verified;
  const conformance = await conformanceResult;
  const conformanceSkipped: boolean = conformance.skipped;

  void {
    depositAmount,
    transferStatus,
    transferRecipient,
    cosmosTransferSignChain,
    cosmosInlineTransferSignChain,
    evmProfileTransferTo,
    evmDirectTransferTo,
    withdrawRecipient,
    withdrawExpiry,
    cosmosWithdrawSignChain,
    cosmosInlineWithdrawSignChain,
    evmProfileWithdrawTo,
    evmDirectWithdrawTo,
    relayWithdrawPayloadHash,
    evmRelayWithdrawTo,
    evmRelayWithdrawRecipient,
    relaySigner,
    spendableTotal,
    nextScanAfterHeight,
    nullifierUsed,
    dappReserveInvariant,
    cosmosReserveDenom,
    publicReserveInvariant,
    auditVerified,
    conformanceSkipped,
    cosmosPreparedTransferPlanAction
  };
}

const evm = createClairveilEvmClient({
  contractAddress: "0x1111111111111111111111111111111111111111",
  chainId: "0x539",
  shieldedPrefix: "demos",
  defaultDenom: "udemo"
});
// @ts-expect-error Direct EVM deposit calldata requires the DepositCircuit proof.
evm.buildDepositTransaction({ amount: "1udemo" });
evm.buildDepositTransaction({ amount: "1udemo", proof: new Uint8Array([1]) });
const selector: string = functionSelector("deposit((bytes,bytes,bytes))");
const bech32: string = evmAddressToBech32("0x1111111111111111111111111111111111111111", "demo");
const evmAddress: string = bech32AddressToEvm(bech32, "demo");
const evmExistingTransferMessage = {
  creator: "demo1example",
  proof: new Uint8Array([1]),
  root: new Uint8Array(32),
  nullifiers: [new Uint8Array(32), new Uint8Array(32)],
  newCommitments: [new Uint8Array(32), new Uint8Array(32)],
  cipherTexts: [new Uint8Array([1]), new Uint8Array([2])],
  viewTags: [new Uint8Array([3, 4]), new Uint8Array([5, 6])],
  userPrivacyPolicy: 0,
  userDisclosureDigest: new Uint8Array(),
  userDisclosureMode: 0,
  userDisclosureTargetPubkey: new Uint8Array(),
  userDisclosurePayload: new Uint8Array(),
  auditDisclosureDigest: new Uint8Array(),
  auditDisclosureTargetPubkey: new Uint8Array(),
  auditDisclosurePayload: new Uint8Array(),
  selfViewDisclosureDigest: new Uint8Array(),
  selfViewDisclosurePayload: new Uint8Array(),
  expiresAtUnix: 4102448400n
};
const evmExistingWithdrawMessage = {
  creator: "demo1example",
  proof: new Uint8Array([1]),
  root: new Uint8Array(32),
  nullifier: new Uint8Array(32),
  amount: "1udemo",
  recipient: evmAddressToBech32("0x1111111111111111111111111111111111111111", "demo"),
  chainId: "demo-1",
  expiresAtUnix: 4102448400n
};
const evmTransferTransactionResult = evm.buildTransferTransaction({
  message: evmExistingTransferMessage,
  chainNowUnix: 4102444800
});
const evmWithdrawTransactionResult = evm.buildWithdrawTransaction({ message: evmExistingWithdrawMessage });
evm.buildTransferTransaction({
  inputs: [],
  chainNowUnix: 4102444800,
  proverAdapter: undefined as never,
  checkNullifiers: async () => new Map()
});
// @ts-expect-error Direct EVM transfer proof generation requires nullifier verification.
evm.buildTransferTransaction({ inputs: [], proverAdapter: undefined as never });
evm.buildWithdrawTransaction({
  notes: [],
  proverAdapter: undefined as never,
  checkNullifiers: async () => new Map()
});
// @ts-expect-error Direct EVM withdraw proof generation requires nullifier verification.
evm.buildWithdrawTransaction({ notes: [], proverAdapter: undefined as never });
const relayPayloadForTypeCheck = {} as PreparedWithdrawPayload;
evm.buildWithdrawTransaction({
  payload: relayPayloadForTypeCheck,
  chainNowUnix: 4102444800
});
evm.buildWithdrawTransaction({
  payload: relayPayloadForTypeCheck,
  chain_now_unix: 4102444800
});
evm.buildWithdrawTransaction({
  message: evmExistingWithdrawMessage,
  payload: relayPayloadForTypeCheck
});
// @ts-expect-error Relay payload builds require an explicit chain time.
evm.buildWithdrawTransaction({ payload: relayPayloadForTypeCheck });
// @ts-expect-error A direct withdraw timestamp cannot validate a relay payload.
evm.buildWithdrawTransaction({ payload: relayPayloadForTypeCheck, now_unix: 4102444800 });

async function evmTransactionTypeSmoke() {
  const transfer = await evmTransferTransactionResult;
  const transferMessage = transfer.message;
  const maybeTransferPayload = transfer.payload;
  const maybeTransferProof = transfer.proof;
  const withdraw = await evmWithdrawTransactionResult;
  const withdrawMessage = withdraw.message;
  const maybeWithdrawPayload = withdraw.payload;
  const maybeWithdrawProof = withdraw.proof;
  const maybeWithdrawProverPayload = withdraw.proverPayload;
  const maybeWithdrawSelectedNote = withdraw.selectedNote;

  void {
    transferMessage,
    maybeTransferPayload,
    maybeTransferProof,
    withdrawMessage,
    maybeWithdrawPayload,
    maybeWithdrawProof,
    maybeWithdrawProverPayload,
    maybeWithdrawSelectedNote
  };
}

void {
  shielded,
  payrollPreparation,
  payrollPlan,
  payrollRegistryEntry,
  preparedPayrollOperation,
  material,
  cosmos,
  publicClient,
  dappClient,
  evmProfileDappClient,
  evmDirectDappClient,
  depositInput,
  evmProfileDepositInput,
  transferInput,
  withdrawInput,
  relayWithdrawInput,
  scanInput,
  auditDisclosureInput,
  invalidWalletType,
  cosmosDepositUsingConfiguredProver,
  evmCompatibleDepositInput,
  depositResult,
  evmProfileDepositResult,
  evmProfileInlineDepositResult,
  evmDirectInlineDepositResult,
  transferResult,
  withdrawResult,
  relayWithdrawResult,
  renewedReservations,
  proofReadyReservations,
  replanReservations,
  manualReviewResolution,
  scanResult,
  dappReserveResult,
  publicFetchJsonResult,
  cosmosFetchJsonResult,
  auditDisclosureResult,
  conformanceResult,
  reservationContract,
  reservationContractVersion,
  cosmosReserveResult,
  publicReserveResult,
  endpointSetOnlyCosmos,
  endpointSetOnlyPublic,
  browserDappTypeSmoke,
  evmTransactionTypeSmoke,
  evm,
  selector,
  bech32,
  evmAddress
};

import { createCustodyProvider, type CustodyTransport } from 'clairveiljs/custody-provider';
import { createClairveilDappClient } from 'clairveiljs/dapp';
import { createWalletKernel, type WalletKernel } from 'clairveiljs/wallet-kernel';
function custodyPublicTypes(transport: CustodyTransport) {
  const provider = createCustodyProvider({ transport });
  const client = createClairveilDappClient({ custodyProvider: provider });
  client.getCapabilities({ protocolVersion: '1' });
  // @ts-expect-error The new DApp facade has no private Cosmos client.
  client.cosmos;
  // @ts-expect-error Public operations cannot accept legacy root material.
  client.prepareDeposit({ rootSeed: new Uint8Array(32), signatureBase64: 'synthetic' });
  // @ts-expect-error The registry does not allow generic signer RPCs.
  provider.request({ method: 'personal_sign', params: {} });
  // @ts-expect-error Full schema-generated params keep required fields.
  client.beginSubmission({ operationId: 'fixture' });
  // @ts-expect-error Kernel construction needs host authority and durable checkpoint hooks.
  createWalletKernel({ identity: custodyIdentity, client: cosmos });
}
void custodyPublicTypes;

async function kernelWorkflowTypes(kernel: WalletKernel, actor: import('clairveiljs/chain-wallet').ChainActor, prover: Parameters<WalletKernel['proveDeposit']>[0]['prover']) {
  const input = { operationId: 'synthetic-deposit', actor, amount: '7uclair' };
  const proven = await kernel.proveDeposit({ ...input, prover });
  const prepared = await kernel.prepareDeposit({ ...input, ...proven });
  const material: import('clairveiljs/note').DepositMaterial = proven.depositMaterial;
  const proof: string | Uint8Array = proven.proofHex ?? proven.proof;
  const preparedIdentity: PublicPrivacyIdentity = prepared.privacyAccount;
  const scanned = await kernel.scan({ operationId: 'synthetic-scan', includeFoundNotes: true });
  const scanIdentity: PublicPrivacyIdentity = scanned.privacyAccount;
  const address: string = scanned.privacyAccount.shieldedAddress;
  // @ts-expect-error Scans expose the public identity, not secret root material.
  scanned.privacyAccount.rootSeed;
  // @ts-expect-error A malformed proof cannot be handed to deposit preparation.
  kernel.prepareDeposit({ ...input, ...proven, proof: {} });
  // @ts-expect-error The kernel does not accept a legacy wallet override.
  kernel.scan({ operationId: 'legacy-scan', wallet: {} });
  return { material, proof, preparedIdentity, scanIdentity, address };
}
void kernelWorkflowTypes;

import { queryActiveAuditSnapshotV2, assertAuditSnapshotCurrentV2, parseAuditKeyRecordV2, type AuditSnapshotOptionsV2, type AuditQueryProviderV2 } from 'clairveiljs/audit-config-v2';
async function auditSnapshotTypes(options: AuditSnapshotOptionsV2, query: AuditQueryProviderV2) {
  const snapshot = await queryActiveAuditSnapshotV2({ ...options, query, chainId: 'synthetic' });
  const viaClient = await cosmos.queryActiveAuditSnapshotV2(options);
  const epoch: string = snapshot.epoch;
  const current = assertAuditSnapshotCurrentV2(snapshot, viaClient);
  // @ts-expect-error Public snapshots are immutable.
  snapshot.keyRecord.origin.height = '2';
  // @ts-expect-error Unsafe number input is forbidden at the 64-bit boundary.
  parseAuditKeyRecordV2(new Uint8Array(261), { networkDigest: new Uint8Array(32), initialHeight: 10 });
  // @ts-expect-error An explicit independent artifact digest is required.
  queryActiveAuditSnapshotV2({ query, chainId: 'synthetic', expectedCircuitIdentity: options.expectedCircuitIdentity, artifactManifestBytes: options.artifactManifestBytes });
  // @ts-expect-error Arbitrary cached objects are not branded query snapshots.
  assertAuditSnapshotCurrentV2({}, snapshot);
  return { epoch, current };
}
void auditSnapshotTypes;

// Wallet-only V2 audit construction is independent of V1 execution declarations.
import { buildAuditPublicInputsV2, prepareAuditAuthorizationV2, createAuditOutputEffectV2, type AuditBindingInputV2, type AuditEncryptionBackendV2 } from "clairveiljs/audit-authorization-v2";
import { createAuditNativeBackendV2 } from "clairveiljs/audit-native-node";
declare const auditBindingInput: AuditBindingInputV2;
declare const auditEncryptionBackend: AuditEncryptionBackendV2;
const auditPi: bigint[] = buildAuditPublicInputsV2(auditBindingInput);
void auditPi;
void createAuditOutputEffectV2(1, 0, { commitment: new Uint8Array(32), ciphertext: new Uint8Array(406) });
void prepareAuditAuthorizationV2({ ...auditBindingInput, plaintext: [], backend: auditEncryptionBackend, getCurrentSnapshot: async () => auditBindingInput.snapshot });
void createAuditNativeBackendV2({ executablePath: "/trusted/native", sha256: "a".repeat(64) });

// V2 proving consumes full witness bytes and requires an exact-artifact local verifier.
import { createAuditProverV2, type AuditProofVerifierV2, type AuditProverV2 } from "clairveiljs/audit-prover-v2";
import { createAuditNativeVerifierV2 } from "clairveiljs/audit-verifier-node";
import type { PreparedAuditAuthorizationV2 } from "clairveiljs/audit-authorization-v2";
async function auditProverTypes(prepared: PreparedAuditAuthorizationV2, verifier: AuditProofVerifierV2, witness: Uint8Array) {
  const prover: AuditProverV2 = createAuditProverV2({baseUrl:"https://prover.example.invalid", verifier});
  const result = await prover.prove({prepared,witness});
  const proofBytes: Uint8Array = result.proof; void proofBytes;
  // @ts-expect-error local verifier is mandatory
  createAuditProverV2({baseUrl:"https://prover.example.invalid"});
  // @ts-expect-error witness must be encoded bytes, never a JSON record
  prover.prove({prepared,witness:{secret:1}});
  // @ts-expect-error verifier must report literal true after verification
  createAuditProverV2({baseUrl:"https://prover.example.invalid",verifier:{verify:async()=>false}});
}
void auditProverTypes; void createAuditNativeVerifierV2;

// Explicit V2 transaction construction stays separate from signing and submission.
import { buildCosmosTransactionV2, buildEvmTransactionV2 } from "clairveiljs/transactions-v2";
void buildCosmosTransactionV2; void buildEvmTransactionV2;

import { prepareAuditTransactionV2, type AuditTransactionInputV2 } from 'clairveiljs/wallet-kernel-v2';
import { decodeUserDisclosureFromScanOutputV2, type AuditDisclosureReportV2 } from 'clairveiljs/disclosure-v2';
declare const auditTransactionInput: AuditTransactionInputV2;
void prepareAuditTransactionV2(auditTransactionInput);
declare const auditDisclosureReport: AuditDisclosureReportV2;
const auditDisclosureVersion: 'privacy-fixed-v2' = auditDisclosureReport.payload.version;
void auditDisclosureVersion; void decodeUserDisclosureFromScanOutputV2;
