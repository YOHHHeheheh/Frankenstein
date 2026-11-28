export default function Hero({ onVerifyClick, onSwitchTab }) {
  return (
    <section className="max-w-[1120px] mx-auto px-4 sm:px-6 pt-12 pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left: Clean Editorial Typography */}
        <div className="lg:col-span-6 flex flex-col items-start text-left">
          <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-[-0.035em] leading-[1.06] text-white">
            Verify. Trust.
            <br />
            <span className="text-[#7cff2b]">Authenticate.</span>
          </h1>

          <p className="text-[15px] sm:text-[17px] text-[#94a3b8] font-normal leading-relaxed max-w-md mt-4">
            Cryptographic SHA-256 &amp; perceptual hash provenance on Polygon Amoy, paired with
            local forensic inspection.
          </p>

          <div className="flex flex-wrap items-center gap-3 mt-7">
            <button
              type="button"
              onClick={onVerifyClick}
              className="bg-[#7cff2b] hover:bg-[#93ff52] text-black font-semibold px-6 py-2.5 rounded-full text-[14px] transition-colors flex items-center gap-2 cursor-pointer"
            >
              <span>Verify Document</span>
              <span aria-hidden="true">→</span>
            </button>

            <button
              type="button"
              onClick={() => onSwitchTab('issuer')}
              className="bg-white/[0.05] hover:bg-white/[0.1] text-white border border-white/10 px-5 py-2.5 rounded-full text-[14px] font-medium transition-colors flex items-center gap-2 cursor-pointer"
            >
              <span>Issue Proof</span>
            </button>
          </div>
        </div>

        {/* Right: Neon Creation Hands Visual */}
        <div className="lg:col-span-6 flex items-center justify-center">
          <div className="relative w-full max-w-[540px] flex items-center justify-center">
            <img
              src="/assets/hands.png"
              alt="The Frankenstein Ledger — Digital Attestation"
              className="w-full h-auto object-contain mix-blend-screen"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
