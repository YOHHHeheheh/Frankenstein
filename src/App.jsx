import { useState, useRef, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import PublicVerifier from './components/PublicVerifier';
import IssuerPortal from './components/IssuerPortal';
import MetaMaskModal from './components/MetaMaskModal';
import Footer from './components/Footer';
import { useScrollReveal } from './hooks/useScrollReveal';
import { checkHealth } from './api/client';

export default function App() {
  const [activeTab, setActiveTab] = useState('verifier');
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletAddress, setWalletAddress] = useState(null);
  const [latencyMs, setLatencyMs] = useState(0);
  const [healthStatus, setHealthStatus] = useState({ status: 'checking' });
  const [mintedRegistry, setMintedRegistry] = useState([]);

  const verifierPanelRef = useRef(null);
  const issuerPanelRef = useRef(null);

  useScrollReveal(activeTab);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await checkHealth();
      setHealthStatus(data);
      if (typeof data.latencyMs === 'number') {
        setLatencyMs(data.latencyMs);
      }
    } catch (err) {
      setHealthStatus({ status: 'offline', error: err.message });
    }
  }, []);

  // Poll backend /health on mount and every 15s for real connectivity & latency
  useEffect(() => {
    refreshHealth();
    const interval = setInterval(refreshHealth, 15000);
    return () => clearInterval(interval);
  }, [refreshHealth]);

  useEffect(() => {
    const verifierEl = verifierPanelRef.current;
    const issuerEl = issuerPanelRef.current;
    const onVerifierMatch = () => setActiveTab('verifier');
    const onIssuerMatch = () => setActiveTab('issuer');
    verifierEl?.addEventListener('beforematch', onVerifierMatch);
    issuerEl?.addEventListener('beforematch', onIssuerMatch);
    return () => {
      verifierEl?.removeEventListener('beforematch', onVerifierMatch);
      issuerEl?.removeEventListener('beforematch', onIssuerMatch);
    };
  }, []);

  const handleSwitchTab = (tab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleVerifyClick = () => {
    setActiveTab('verifier');
    setTimeout(() => {
      document.getElementById('verifier-dropzone')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  return (
    <>
      {/* Neon Obsidian Ambient Radial Backdrop Gradients */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="ambient-float absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[550px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#7cff2b]/12 via-[#15803d]/10 to-transparent blur-3xl opacity-75" />
        <div className="ambient-float-delay absolute top-[35%] -left-48 w-[600px] h-[600px] bg-[radial-gradient(circle,_var(--tw-gradient-stops))] from-[#052e16]/70 via-[#16a34a]/10 to-transparent blur-3xl opacity-55" />
        <div className="ambient-float-delay-2 absolute top-[60%] -right-48 w-[650px] h-[650px] bg-[radial-gradient(circle,_var(--tw-gradient-stops))] from-[#7cff2b]/10 via-[#052e16]/60 to-transparent blur-3xl opacity-45" />
      </div>

      {/* Scroll Progress Indicator */}
      <div className="fixed top-0 left-0 right-0 h-[2px] z-[60] pointer-events-none">
        <div className="scroll-progress-bar h-full w-full bg-gradient-to-r from-[#7cff2b] via-[#4ade80] to-[#10b981]" />
      </div>

      <Navbar
        activeTab={activeTab}
        onSwitchTab={handleSwitchTab}
        onOpenWallet={() => setWalletModalOpen(true)}
        walletAddress={walletAddress}
        latencyMs={latencyMs}
        healthStatus={healthStatus}
      />

      <main className="w-full pb-16 flex-1 pt-16 relative z-10">
        <Hero onVerifyClick={handleVerifyClick} onSwitchTab={handleSwitchTab} />

        <div
          ref={verifierPanelRef}
          role="tabpanel"
          id="tab-verifier"
          aria-labelledby="nav-btn-verifier"
          hidden={activeTab !== 'verifier' ? 'until-found' : undefined}
          className={`w-full ${activeTab === 'verifier' ? 'tab-content-enter' : ''}`}
        >
          <PublicVerifier
            latencyMs={latencyMs}
            onLatencySample={(ms) => setLatencyMs(ms)}
            mintedRegistry={mintedRegistry}
          />
        </div>

        <div
          ref={issuerPanelRef}
          role="tabpanel"
          id="tab-issuer"
          aria-labelledby="nav-btn-issuer"
          hidden={activeTab !== 'issuer' ? 'until-found' : undefined}
          className={`w-full ${activeTab === 'issuer' ? 'tab-content-enter' : ''}`}
        >
          <IssuerPortal
            onProofMinted={(proof) => setMintedRegistry((prev) => [proof, ...prev])}
          />
        </div>
      </main>

      <MetaMaskModal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        walletAddress={walletAddress}
        onWalletConnected={(addr) => setWalletAddress(addr)}
        healthStatus={healthStatus}
      />

      <Footer
        onSwitchTab={handleSwitchTab}
      />
    </>
  );
}
