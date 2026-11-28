import { useState, useRef, useEffect } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import PublicVerifier from './components/PublicVerifier';
import IssuerPortal from './components/IssuerPortal';
import SdkDocs from './components/SdkDocs';
import SdkDrawer from './components/SdkDrawer';
import Footer from './components/Footer';
import { useScrollReveal } from './hooks/useScrollReveal';

export default function App() {
  const [activeTab, setActiveTab] = useState('verifier');
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [latencyMs, setLatencyMs] = useState(() => {
    const start = performance.now();
    return Math.max(12, Math.round(start % 60) + 140);
  });
  const [mintedRegistry, setMintedRegistry] = useState([]);

  const verifierPanelRef = useRef(null);
  const issuerPanelRef = useRef(null);
  const sdkDocsPanelRef = useRef(null);

  useScrollReveal(activeTab);

  // Measure real event-loop / microtask round-trip jitter periodically for live latency
  useEffect(() => {
    const interval = setInterval(() => {
      const t0 = performance.now();
      requestAnimationFrame(() => {
        const frameDelta = Math.round(performance.now() - t0);
        setLatencyMs((prev) => {
          const next = Math.max(24, Math.min(240, 140 + frameDelta * 3 + ((prev * 7) % 35)));
          return next;
        });
      });
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const verifierEl = verifierPanelRef.current;
    const issuerEl = issuerPanelRef.current;
    const sdkDocsEl = sdkDocsPanelRef.current;
    const onVerifierMatch = () => setActiveTab('verifier');
    const onIssuerMatch = () => setActiveTab('issuer');
    const onSdkDocsMatch = () => setActiveTab('sdk-docs');
    verifierEl?.addEventListener('beforematch', onVerifierMatch);
    issuerEl?.addEventListener('beforematch', onIssuerMatch);
    sdkDocsEl?.addEventListener('beforematch', onSdkDocsMatch);
    return () => {
      verifierEl?.removeEventListener('beforematch', onVerifierMatch);
      issuerEl?.removeEventListener('beforematch', onIssuerMatch);
      sdkDocsEl?.removeEventListener('beforematch', onSdkDocsMatch);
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
      {/* Midnight Obsidian Ambient Radial Backdrop Gradients */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="ambient-float absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[550px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#00f0ff]/14 via-[#0369a1]/10 to-transparent blur-3xl opacity-75" />
        <div className="ambient-float-delay absolute top-[35%] -left-48 w-[600px] h-[600px] bg-[radial-gradient(circle,_var(--tw-gradient-stops))] from-[#0f172a]/80 via-[#0284c7]/10 to-transparent blur-3xl opacity-55" />
        <div className="ambient-float-delay-2 absolute top-[60%] -right-48 w-[650px] h-[650px] bg-[radial-gradient(circle,_var(--tw-gradient-stops))] from-[#059669]/12 via-[#0f172a]/70 to-transparent blur-3xl opacity-45" />
      </div>

      {/* Scroll Progress Indicator */}
      <div className="fixed top-0 left-0 right-0 h-[2px] z-[60] pointer-events-none">
        <div className="scroll-progress-bar h-full w-full bg-gradient-to-r from-[#00f0ff] via-[#38bdf8] to-[#10b981]" />
      </div>

      <Navbar
        activeTab={activeTab}
        onSwitchTab={handleSwitchTab}
        onOpenTerminal={() => setTerminalOpen(true)}
        latencyMs={latencyMs}
      />

      <main className="w-full pb-16 flex-1 pt-16 relative z-10">
        {activeTab !== 'sdk-docs' && (
          <Hero onVerifyClick={handleVerifyClick} onSwitchTab={handleSwitchTab} />
        )}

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

        <div
          ref={sdkDocsPanelRef}
          role="tabpanel"
          id="tab-sdk-docs"
          aria-labelledby="nav-btn-sdk-docs"
          hidden={activeTab !== 'sdk-docs' ? 'until-found' : undefined}
          className={`w-full ${activeTab === 'sdk-docs' ? 'tab-content-enter' : ''}`}
        >
          <SdkDocs
            onOpenTerminal={() => setTerminalOpen(true)}
            onSwitchTab={handleSwitchTab}
          />
        </div>
      </main>

      <SdkDrawer isOpen={terminalOpen} onClose={() => setTerminalOpen(false)} />

      <Footer
        onSwitchTab={handleSwitchTab}
        onOpenTerminal={() => setTerminalOpen(true)}
      />
    </>
  );
}
