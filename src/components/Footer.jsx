import { REGISTRY_CONTRACT_FULL } from '../data/presets';

export default function Footer({ onSwitchTab, onOpenTerminal }) {
  const scrollToTopVerifier = () => {
    onSwitchTab('verifier');
    setTimeout(() => {
      document.getElementById('verifier-dropzone')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  return (
    <footer className="snap-block w-full bg-[#070709]/80 backdrop-blur-2xl text-[#94a3b8] text-[11px] border-t border-white/[0.08] pt-8 pb-12 mt-16 relative z-10 scroll-reveal reveal-on-scroll">
      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 flex flex-col gap-6">
        <div className="text-[11px] leading-relaxed border-b border-white/[0.08] pb-4 flex flex-col gap-1.5">
          <p>
            * Cryptographic attestation verifies that the exact SHA-256 byte payload exists on the
            Polygon Amoy PoS network (Chain ID: 80002). Neural forensics inference runs client-side
            pre-processing followed by decentralized AI evaluation for generative noise, GAN
            artifacts, and Error Level Analysis (ELA).
          </p>
          <p>
            Registry Smart Contract:{' '}
            <span className="font-mono text-[#00f0ff]">{REGISTRY_CONTRACT_FULL}</span>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-6 py-2">
          <div className="flex flex-col gap-2">
            <span className="text-white font-semibold text-[12px]">Verify</span>
            <button
              type="button"
              onClick={scrollToTopVerifier}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              Public Verifier
            </button>
            <button
              type="button"
              onClick={scrollToTopVerifier}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              Upload &amp; Check
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-white font-semibold text-[12px]">Issuers</span>
            <button
              type="button"
              onClick={() => onSwitchTab('issuer')}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              Issuer Portal
            </button>
            <button
              type="button"
              onClick={() => onSwitchTab('issuer')}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              Organization DIDs
            </button>
            <button
              type="button"
              onClick={() => onSwitchTab('issuer')}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              ERC-721 Proofs
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-white font-semibold text-[12px]">Developers</span>
            <button
              type="button"
              onClick={() => onSwitchTab('sdk-docs')}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              SDK Docs &amp; Architecture
            </button>
            <a
              className="hover:text-[#00f0ff] transition-colors"
              href="https://amoy.polygonscan.com"
              rel="noopener noreferrer"
              target="_blank"
            >
              Polygon Amoy Scan
            </a>
            <button
              type="button"
              onClick={onOpenTerminal}
              className="text-left hover:text-[#00f0ff] transition-colors cursor-pointer"
            >
              SDK Terminal
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-white font-semibold text-[12px]">Architecture</span>
            <span className="text-[#94a3b8]/80">ViT Forensics L/14</span>
            <span className="text-[#94a3b8]/80">Error Level Analysis</span>
            <span className="text-[#94a3b8]/80">Zero-Knowledge Specs</span>
            <span className="text-[#94a3b8]/80">High-Pass Filters</span>
          </div>

          <div className="flex flex-col gap-2 col-span-2 sm:col-span-1">
            <span className="text-white font-semibold text-[12px]">Legal</span>
            <span className="text-[#94a3b8]/80">Privacy Policy</span>
            <span className="text-[#94a3b8]/80">Terms of Attestation</span>
            <span className="text-[#94a3b8]/80">Sales Policy</span>
            <span className="text-[#94a3b8]/80">Legal Notices</span>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px]">
          <div>Copyright © 2025 VeriProof Inc. All rights reserved.</div>
          <div className="flex flex-wrap items-center gap-3">
            <span>Privacy Policy</span>
            <span>|</span>
            <span>Terms of Use</span>
            <span>|</span>
            <span>Site Map</span>
            <span>|</span>
            <span className="text-white font-medium">India</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
