import MetaMaskLogo from './MetaMaskLogo';

export default function Navbar({
  activeTab,
  onSwitchTab,
  onOpenWallet,
  walletAddress,
  latencyMs,
  healthStatus,
}) {
  const apiStatus = healthStatus?.status || 'checking';
  const isOnline = apiStatus === 'ok' || apiStatus === 'degraded';

  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-white/[0.06] bg-[#040704]/85 backdrop-blur-md">
      <div className="mx-auto px-4 sm:px-6 flex items-center justify-between max-w-[1120px] h-14">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onSwitchTab('verifier')}
          className="flex items-center gap-2.5 cursor-pointer group"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
            <rect x="2" y="2" width="6" height="6" fill="#7cff2b" />
            <rect x="14" y="2" width="6" height="6" fill="#ffffff" />
            <rect x="8" y="8" width="6" height="6" fill="#ffffff" />
            <rect x="14" y="8" width="6" height="6" fill="#7cff2b" />
            <rect x="2" y="14" width="6" height="6" fill="#7cff2b" />
            <rect x="14" y="14" width="6" height="6" fill="#ffffff" />
          </svg>
          <span className="text-[14px] font-semibold tracking-tight text-white">
            Frankenstein <span className="text-[#7cff2b]">Ledger</span>
          </span>
        </button>

        {/* Minimal Text Navigation */}
        <nav
          role="tablist"
          aria-label="Workspace Views"
          className="flex items-center gap-6 sm:gap-8"
        >
          {[
            { id: 'verifier', label: 'Verifier' },
            { id: 'issuer', label: 'Issuer' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`nav-btn-${tab.id}`}
                aria-selected={active}
                onClick={() => onSwitchTab(tab.id)}
                className={`relative py-4 text-[13px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-[#889288] hover:text-white'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#7cff2b]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Status + MetaMask */}
        <div className="flex items-center gap-3">
          <span
            className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono text-[#889288]"
            title={isOnline ? 'Polygon Amoy Connected' : 'API Offline'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline ? 'bg-[#7cff2b]' : 'bg-[#ef4444]'
              }`}
            />
            <span>{latencyMs ? `${latencyMs}ms` : '--'}</span>
          </span>

          <button
            type="button"
            onClick={onOpenWallet}
            title={walletAddress ? `MetaMask: ${walletAddress}` : 'Connect MetaMask'}
            aria-label="Open MetaMask Wallet"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors cursor-pointer"
          >
            <MetaMaskLogo className="w-4 h-4" />
            {walletAddress && (
              <span className="hidden md:inline text-[11px] font-mono text-[#cbd5e1]">
                {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
