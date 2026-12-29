import { createClairveilBrowserDappClient } from "clairveiljs/browser-dapp";
import { createEip1193WalletAdapter } from "clairveiljs/evm";

async function ensureEvmChain(provider, {
  evmChainId,
  evmRpc,
  chainName = "Clairveil EVM",
  nativeCurrency = { name: "CLAIR", symbol: "CLAIR", decimals: 18 }
}) {
  const onTargetChain = async () => BigInt(await provider.request({ method: "eth_chainId" })) === BigInt(evmChainId);
  const switchChain = () => provider.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: evmChainId }]
  });
  if (await onTargetChain()) return;
  try {
    await switchChain();
  } catch (error) {
    if (error?.code !== 4902 || !evmRpc) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: evmChainId, chainName, rpcUrls: [evmRpc], nativeCurrency }]
    });
    if (await onTargetChain()) return;
    await switchChain();
  }
  if (!await onTargetChain()) {
    throw new Error(`EVM wallet chain ID does not match configured evmChainId ${evmChainId}`);
  }
}

async function latestChainBlockTimeUnix(rest) {
  const response = await fetch(`${rest.replace(/\/$/, "")}/cosmos/base/tendermint/v1beta1/blocks/latest`);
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

export function runMinimalMetaMaskFlow({ provider, ...options }) {
  return runMinimalEvmFlow({ ...options, provider, wallet: "metamask" });
}

export async function runMinimalEvmFlow({
  provider,
  wallet,
  chainId = "evm-local",
  rest = "http://127.0.0.1:1317",
  rpc = "http://127.0.0.1:26657",
  proverUrl = "http://127.0.0.1:8080",
  evmRpc = "http://127.0.0.1:8545",
  evmChainId = "0x32f",
  evmPrivacyPrecompileAddress,
  accountPrefix = "clair",
  shieldedPrefix = `${accountPrefix}s`,
  denom = "uclair",
  depositAmount = `10${denom}`,
  transferAmount = `1${denom}`,
  recipientShieldedAddress,
  chainName = "Clairveil EVM",
  nativeCurrency,
  profileId = "clairveil-evm",
  profileLabel = "Clairveil EVM",
  displayDenom = "CLAIR",
  coinDecimals = 6,
  evmGasLimit = "0x989680",
  evmSendGasLimit = "0x5208",
  evmFinalityPolicy,
  depositProofProvider,
  waitForDeposit = true,
  waitForTransfer = false
}) {
  if (!provider) {
    throw new Error("The selected EVM provider is required");
  }
  if (typeof depositProofProvider !== "function") {
    throw new Error("depositProofProvider is required to build the canonical EVM DepositCircuit proof");
  }
  if (!evmPrivacyPrecompileAddress) {
    throw new Error("evmPrivacyPrecompileAddress is required from the target chain configuration");
  }
  if ((waitForDeposit || waitForTransfer) && evmFinalityPolicy == null) {
    throw new Error("evmFinalityPolicy is required when waiting for an EVM transaction");
  }

  const clairveil = createClairveilBrowserDappClient({
    profile: {
      id: profileId,
      label: profileLabel,
      chainName,
      transport: "evm",
      wallet,
      chainId,
      rest,
      rpc,
      proverUrl,
      evmRpc,
      evmChainId,
      evmChainName: chainName,
      evmNativeDenom: denom,
      evmPrivacyPrecompileAddress,
      evmGasLimit,
      evmSendGasLimit,
      accountPrefix,
      shieldedPrefix,
      denom,
      displayDenom,
      coinDecimals
    },
    evmFinalityPolicy
  });

  await ensureEvmChain(provider, {
    evmChainId,
    evmRpc,
    chainName,
    nativeCurrency
  });

  const evmAccount = await createEip1193WalletAdapter({ provider }).getAddress();
  const identity = clairveil.evmAccountIdentity(evmAccount);
  const evmWallet = createEip1193WalletAdapter({ provider, account: evmAccount });
  const privacyRequest = await clairveil.signEvmPrivacyRoot({ provider, account: evmAccount });

  const deposit = await clairveil.prepareDeposit({
    ...privacyRequest,
    evmWallet,
    amount: depositAmount,
    depositProofProvider
  });
  const depositTxHash = await clairveil.sendEvmTransaction({
    wallet: evmWallet,
    transaction: deposit.transaction
  });
  const depositReceipt = waitForDeposit
    ? await clairveil.waitForEvmTransaction(depositTxHash, {
        privacyTransaction: deposit.transaction,
        sender: evmAccount
      })
    : null;
  if (waitForDeposit && !depositReceipt?.ok) {
    throw new Error(depositReceipt?.error || depositReceipt?.errors?.[0] || "EVM deposit was not confirmed");
  }

  const scan = await clairveil.scanWalletNotes({
    ...privacyRequest,
    includeFoundNotes: true
  });

  let transfer = null;
  let transferTxHash = "";
  let transferReceipt = null;
  if (recipientShieldedAddress) {
    const chainNowUnix = await latestChainBlockTimeUnix(rest);
    transfer = await clairveil.prepareTransfer({
      ...privacyRequest,
      evmWallet,
      amount: transferAmount,
      recipient: recipientShieldedAddress,
      allowPlanStep: false,
      chainNowUnix,
      expiresAtUnix: chainNowUnix + 1800
    });
    transferTxHash = await clairveil.sendEvmTransaction({
      wallet: evmWallet,
      transaction: transfer.transaction
    });
    transferReceipt = waitForTransfer
      ? await clairveil.waitForEvmTransaction(transferTxHash, {
          privacyTransaction: transfer.transaction,
          sender: evmAccount
        })
      : null;
    if (waitForTransfer && !transferReceipt?.ok) {
      throw new Error(transferReceipt?.error || transferReceipt?.errors?.[0] || "EVM transfer was not confirmed");
    }
  }

  return {
    evmAccount,
    identity,
    deposit,
    depositTxHash,
    depositReceipt,
    scan,
    transfer,
    transferTxHash,
    transferReceipt
  };
}
