import { useState, useEffect } from 'react';

export default function Navbar({ activeTab, onSwitchTab, onOpenTerminal, latencyMs }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="fixed top-0 left-0 right-0 w-full z-50 transition-all duration-300">
      <div className={`navbar-glass text-[#f8fafc] ${scrolled ? 'scrolled' : ''}`}>
        <div className="mx-auto px-4 sm:px-6 flex items-center justify-between w-full max-w-[1040px] h-16">
          <div className="flex items-center gap-2.5">
            <span className="font-semibold tracking-tight text-white text-[15px] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#00f0ff] text-[#00f0ff] glow-pulse" />
              Frankstein
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[#94a3b8] font-mono border border-white/[0.08] text-[12px] backdrop-blur-md">
              Amoy Epoch #492,108
            </span>
          </div>

          <div
            role="tablist"
            aria-label="VeriProof Workspace Views"
            className="relative grid grid-cols-2 items-center p-0.5 bg-black/60 rounded-full border border-white/10 shadow-inner"
          >
            {/* Sliding active pill indicator */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-white/15 border border-[#00f0ff]/40 shadow-[0_0_14px_-2px_rgba(0,240,255,0.35)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                activeTab === 'issuer'
                  ? 'translate-x-full opacity-100'
                  : activeTab === 'verifier'
                    ? 'translate-x-0 opacity-100'
                    : 'translate-x-0 opacity-0'
              }`}
            />
            <button
              type="button"
              role="tab"
              id="nav-btn-verifier"
              aria-selected={activeTab === 'verifier'}
              onClick={() => onSwitchTab('verifier')}
              className={`relative z-10 px-3.5 py-1 rounded-full font-medium transition-colors duration-200 flex items-center justify-center gap-1.5 text-[13px] cursor-pointer ${
                activeTab === 'verifier'
                  ? 'text-white'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[15px] transition-colors ${
                  activeTab === 'verifier' ? 'text-[#00f0ff]' : ''
                }`}
              >
                search_check
              </span>
              <span>Public Verifier</span>
            </button>
            <button
              type="button"
              role="tab"
              id="nav-btn-issuer"
              aria-selected={activeTab === 'issuer'}
              onClick={() => onSwitchTab('issuer')}
              className={`relative z-10 px-3.5 py-1 rounded-full font-medium transition-colors duration-200 flex items-center justify-center gap-1.5 text-[13px] cursor-pointer ${
                activeTab === 'issuer'
                  ? 'text-white'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[15px] transition-colors ${
                  activeTab === 'issuer' ? 'text-[#00f0ff]' : ''
                }`}
              >
                verified
              </span>
              <span>Issuer Portal</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[#94a3b8] text-[13px]">
            <span className="hidden lg:flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shadow-[0_0_6px_#10b981]" />
              Latency:{' '}
              <strong className="text-white font-mono font-medium tabular-nums">
                {latencyMs}ms
              </strong>
            </span>
            <span className="hidden lg:inline">•</span>
            <button
              type="button"
              onClick={() => onSwitchTab('sdk-docs')}
              className={`hidden sm:flex items-center gap-0.5 font-medium transition-colors cursor-pointer ${
                activeTab === 'sdk-docs' ? 'text-white' : 'text-[#00f0ff] hover:text-[#38bdf8]'
              }`}
            >
              SDK Docs <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            </button>
            <button
              type="button"
              onClick={onOpenTerminal}
              title="Open Developer SDK Terminal"
              aria-label="Open Developer SDK Terminal"
              className="p-1.5 rounded-md text-[#94a3b8] hover:text-white hover:bg-white/10 transition-colors flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]">terminal</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
