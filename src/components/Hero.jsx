import { SMART_CONTRACT_ADDRESS } from '../data/presets';

export default function Hero({ onVerifyClick, onSwitchTab }) {
  return (
    <section className="snap-block max-w-[1040px] mx-auto px-4 sm:px-6 pt-8 pb-10 text-center">
      <h1 className="hero-animate text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-[-0.035em] leading-[1.08] apple-gradient-text max-w-3xl mx-auto drop-shadow-sm">
        Real-Time Attestation.
        <br />
        <span className="text-[#94a3b8] font-medium">Instant proof. Neural certainty.</span>
      </h1>
      <p className="hero-animate-delay-1 text-[17px] sm:text-[19px] text-[#94a3b8] font-normal leading-relaxed max-w-2xl mx-auto mt-4">
        Blazingly fast on-chain SHA-256 state matching on Polygon Amoy, turbocharged by breakthrough
        multi-layer neural forensics.
      </p>
      <div className="hero-animate-delay-2 flex flex-wrap items-center justify-center gap-4 mt-6">
        <button
          type="button"
          onClick={onVerifyClick}
          className="bg-gradient-to-r from-[#00f0ff] to-[#0284c7] hover:from-[#38bdf8] hover:to-[#0369a1] text-black font-semibold px-5 py-2.5 rounded-full text-[14px] transition-all shadow-lg neon-glow-cyan flex items-center gap-2 cursor-pointer active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[17px] text-black">fact_check</span>
          Verify a Document
        </button>
        <button
          type="button"
          onClick={() => onSwitchTab('issuer')}
          className="bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/15 hover:border-white/30 px-5 py-2.5 rounded-full text-[14px] font-medium transition-all backdrop-blur-xl shadow-sm flex items-center gap-2 cursor-pointer hover:-translate-y-0.5 active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[17px] text-[#94a3b8]">add_circle</span>
          Issue New Proof
        </button>
        <a
          className="apple-blue-link text-[#00f0ff] hover:text-[#38bdf8] hover:underline text-[14px] font-medium inline-flex items-center gap-0.5 ml-2 transition-colors"
          href={`https://amoy.polygonscan.com/address/${SMART_CONTRACT_ADDRESS}`}
          rel="noopener noreferrer"
          target="_blank"
        >
          PolygonScan Explorer{' '}
          <span className="material-symbols-outlined text-[16px] apple-chevron">chevron_right</span>
        </a>
      </div>
    </section>
  );
}
