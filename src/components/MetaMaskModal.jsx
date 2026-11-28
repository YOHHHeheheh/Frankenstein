import { useEffect, useRef, useState } from 'react';
import MetaMaskLogo from './MetaMaskLogo';
import { SMART_CONTRACT_ADDRESS } from '../data/presets';

const AMOY_CHAIN_ID_HEX = '0x13882'; // 80002

export default function MetaMaskModal({
  isOpen,
  onClose,
  walletAddress,
  onWalletConnected,
  healthStatus,
}) {
  const dialogRef = useRef(null);
  const [connecting, setConnecting] = useState(false);
  const [chainId, setChainId] = useState(null);
  const [balanceEth, setBalanceEth] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const hasEthereum = typeof window !== 'undefined' && Boolean(window.ethereum);
  const contractAddress =
    healthStatus?.integrations?.blockchain?.contract_address || SMART_CONTRACT_ADDRESS;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      if (hasEthereum) {
        syncWalletState();
      }
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const syncWalletState = async () => {
    if (!window.ethereum) return;
    try {
      const [accounts, currentChain] = await Promise.all([
        window.ethereum.request({ method: 'eth_accounts' }),
        window.ethereum.request({ method: 'eth_chainId' }),
      ]);
      setChainId(currentChain);
      if (accounts && accounts.length > 0) {
        onWalletConnected?.(accounts[0]);
        const balHex = await window.ethereum.request({
          method: 'eth_getBalance',
          params: [accounts[0], 'latest'],
        });
        const bal = parseInt(balHex, 16) / 1e18;
        setBalanceEth(bal.toFixed(4));
      }
    } catch {
      // Ignore silent sync errors
    }
  };

  const handleConnect = async () => {
    if (!window.ethereum) {
      setErrorMsg('MetaMask extension not detected in this browser.');
      return;
    }
    setErrorMsg(null);
    setConnecting(true);
    try {
      const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts',
      });
      if (accounts && accounts.length > 0) {
        onWalletConnected?.(accounts[0]);
      }
      await syncWalletState();
    } catch (err) {
      setErrorMsg(err?.message || 'MetaMask connection rejected.');
    } finally {
      setConnecting(false);
    }
  };

  const handleSwitchAmoy = async () => {
    if (!window.ethereum) return;
    setErrorMsg(null);
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: AMOY_CHAIN_ID_HEX }],
      });
      await syncWalletState();
    } catch (switchErr) {
      if (switchErr?.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: AMOY_CHAIN_ID_HEX,
                chainName: 'Polygon Amoy Testnet',
                nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 },
                rpcUrls: ['https://rpc-amoy.polygon.technology/'],
                blockExplorerUrls: ['https://amoy.polygonscan.com/'],
              },
            ],
          });
          await syncWalletState();
        } catch (addErr) {
          setErrorMsg(addErr?.message || 'Failed to add Polygon Amoy network.');
        }
      } else {
        setErrorMsg(switchErr?.message || 'Failed to switch network.');
      }
    }
  };

  const isAmoy = chainId?.toLowerCase() === AMOY_CHAIN_ID_HEX;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      onCancel={onClose}
      onClose={onClose}
      aria-labelledby="metamask-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[24px] bg-[#070b07] border border-[#7cff2b]/30 text-[#f8fafc] shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(124,255,43,0.12)] p-0 overflow-hidden"
    >
      <div className="p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#f6851b]/15 border border-[#f6851b]/35 flex items-center justify-center">
              <MetaMaskLogo className="w-6 h-6" />
            </div>
            <div>
              <h3 id="metamask-dialog-title" className="text-[16px] font-semibold text-white">
                MetaMask Wallet
              </h3>
              <span className="text-[11px] font-mono text-[#94a3b8]">
                Polygon Amoy • Chain ID 80002
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MetaMask Wallet"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-[#94a3b8] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="rounded-2xl bg-black/60 border border-white/10 p-4 flex flex-col gap-3 text-[12px]">
          <div className="flex items-center justify-between">
            <span className="text-[#94a3b8]">Wallet Status</span>
            {walletAddress ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[#7cff2b]/15 text-[#7cff2b] border border-[#7cff2b]/35 font-mono text-[11px]">
                Connected
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[#cbd5e1] border border-white/15 font-mono text-[11px]">
                {hasEthereum ? 'Disconnected' : 'Extension Not Detected'}
              </span>
            )}
          </div>

          {walletAddress && (
            <>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-[#94a3b8]">Account</span>
                <span className="font-mono text-white truncate max-w-[230px]">
                  {walletAddress}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#94a3b8]">Network</span>
                <span className={`font-mono ${isAmoy ? 'text-[#7cff2b]' : 'text-[#f59e0b]'}`}>
                  {isAmoy ? 'Polygon Amoy (80002)' : `Chain ${chainId || 'Unknown'}`}
                </span>
              </div>
              {balanceEth !== null && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#94a3b8]">Balance</span>
                  <span className="font-mono text-white">{balanceEth} POL</span>
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
            <span className="text-[#94a3b8]">Registry Contract</span>
            <a
              href={`https://amoy.polygonscan.com/address/${contractAddress}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[#7cff2b] hover:underline truncate max-w-[210px]"
            >
              {contractAddress}
            </a>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-[#f87171] text-[12px]">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          {hasEthereum ? (
            <>
              {!walletAddress ? (
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={connecting}
                  className="w-full py-2.5 px-4 rounded-full bg-[#7cff2b] hover:bg-[#9bff57] text-black font-semibold text-[13px] flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_0_24px_rgba(124,255,43,0.35)]"
                >
                  <MetaMaskLogo className="w-4 h-4" />
                  <span>{connecting ? 'Connecting MetaMask...' : 'Connect MetaMask Wallet'}</span>
                </button>
              ) : (
                !isAmoy && (
                  <button
                    type="button"
                    onClick={handleSwitchAmoy}
                    className="w-full py-2.5 px-4 rounded-full bg-[#7cff2b] hover:bg-[#9bff57] text-black font-semibold text-[13px] flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    Switch to Polygon Amoy (80002)
                  </button>
                )
              )}
            </>
          ) : (
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-full bg-[#f6851b] hover:bg-[#e2761b] text-black font-semibold text-[13px] flex items-center justify-center gap-2 transition-all"
            >
              <MetaMaskLogo className="w-4 h-4" />
              <span>Install MetaMask Extension</span>
            </a>
          )}
        </div>
      </div>
    </dialog>
  );
}
