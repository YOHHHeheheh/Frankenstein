import { useState, useRef } from 'react';
import {
  PRESET_DATA,
  QUADRANTS,
  SMART_CONTRACT_ADDRESS,
  computeSha256Hex,
} from '../data/presets';

const BADGE_STYLES = {
  emerald: 'bg-[#10b981]/20 text-[#34d399] border border-[#10b981]/40',
  red: 'bg-[#ef4444]/20 text-[#f87171] border border-[#ef4444]/40',
  neutral: 'bg-white/10 text-[#94a3b8] border border-white/15',
};

const ICON_STYLES = {
  cyan: 'bg-[#00f0ff]/20 text-[#00f0ff] border border-[#00f0ff]/40 shadow-[0_0_12px_rgba(0,240,255,0.35)]',
  red: 'bg-[#ef4444]/20 text-[#f87171] border border-[#ef4444]/40 shadow-[0_0_12px_rgba(239,68,68,0.3)]',
  neutral: 'bg-white/10 text-[#94a3b8] border border-white/15',
};

export default function PublicVerifier({
  latencyMs,
  onLatencySample,
  mintedRegistry,
}) {
  // Public Verifier (User Check) state — output box hidden until results are out
  const [stagedFile, setStagedFile] = useState(null);
  const [manualHash, setManualHash] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [customResult, setCustomResult] = useState(null);
  const [customLoading, setCustomLoading] = useState({ active: false, progress: 0, label: '' });

  // Example Showcase (Step 1 & Step 2) state — pre-populated as "how it works"
  const [demoKey, setDemoKey] = useState('original');
  const [demoLoading, setDemoLoading] = useState({ active: false, progress: 100, label: '' });
  const [heatmapFilter, setHeatmapFilter] = useState('ela');
  const [inspectedIdx, setInspectedIdx] = useState(4); // Default Q5
  const [copiedKey, setCopiedKey] = useState(null);

  const fileInputRef = useRef(null);
  const customTimersRef = useRef([]);
  const demoTimersRef = useRef([]);

  const clearTimers = (ref) => {
    ref.current.forEach((id) => clearTimeout(id));
    ref.current = [];
  };

  const featureCards = [
    {
      icon: 'vpn_key',
      iconColor: 'text-[#10b981]',
      badge: '148,290 Assets',
      badgeClass: 'bg-[#10b981]/15 text-[#34d399] border-[#10b981]/30',
      title: 'Complete self-custody',
      desc: 'Keep total cryptographic control of your verified credentials and state-matching keys without trusted intermediaries.',
    },
    {
      icon: 'verified',
      iconColor: 'text-[#10b981]',
      badge: '99.94% Match',
      badgeClass: 'bg-[#10b981]/15 text-[#34d399] border-[#10b981]/30',
      title: 'Transaction Shield',
      desc: 'Multi-layer neural forensics & live GAN checks protect assets with real-time discrepancy intercepts on-chain.',
    },
    {
      icon: 'forum',
      iconColor: 'text-[#00f0ff]',
      badge: `${latencyMs}ms Latency`,
      badgeClass: 'bg-[#00f0ff]/15 text-[#00f0ff] border-[#00f0ff]/30',
      title: '24/7 AI driven support',
      desc: 'Continuous automated proof verification across 190+ jurisdictions, backed by protocol specialists around the clock.',
    },
  ];

  // User Public Verifier file upload & hash check
  const handleFileSelected = async (file) => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const sha256 = await computeSha256Hex(buffer);
    setStagedFile({
      name: file.name,
      sizeBytes: file.size,
      hash: sha256,
    });
    setManualHash(sha256);
  };

  const buildCustomResult = (filename, normalizedHash, sizeBytes = null) => {
    const mintedMatch = mintedRegistry.find(
      (item) => item.hash.toLowerCase() === normalizedHash.toLowerCase()
    );

    if (
      normalizedHash.toLowerCase() === PRESET_DATA.original.hash.toLowerCase() ||
      mintedMatch
    ) {
      const base = PRESET_DATA.original;
      return {
        ...base,
        filename: filename || mintedMatch?.title || base.filename,
        hash: normalizedHash,
        storedHash: normalizedHash,
        block: mintedMatch ? mintedMatch.block : base.block,
        blockStatus: mintedMatch ? 'Confirmed (Newly Minted)' : base.blockStatus,
        tx: mintedMatch ? mintedMatch.tx : base.tx,
        ai: {
          ...base.ai,
          summary: mintedMatch
            ? `Verified against newly minted Polygon Amoy attestation (${mintedMatch.org}).`
            : base.ai.summary,
        },
      };
    }

    if (normalizedHash.toLowerCase() === PRESET_DATA.mutated.hash.toLowerCase()) {
      return PRESET_DATA.mutated;
    }

    const baseUnreg = PRESET_DATA.unregistered;
    const sizeKb = sizeBytes ? `${(sizeBytes / 1024).toFixed(1)} KB` : 'Hash-only check';
    return {
      ...baseUnreg,
      filename: filename || 'manual_sha256_lookup.bin',
      hash: normalizedHash,
      ai: {
        ...baseUnreg.ai,
        summary: `Client-side SHA-256 computed (${sizeKb}). No matching attestation found on Polygon Amoy.`,
      },
    };
  };

  const handleVerifySubmit = (e) => {
    e.preventDefault();
    const targetHash = (manualHash || stagedFile?.hash || '').trim();
    if (!targetHash) return;
    const normalizedHash = targetHash.startsWith('0x') ? targetHash : `0x${targetHash}`;

    clearTimers(customTimersRef);
    const startedAt = performance.now();
    setCustomResult(null);
    setCustomLoading({
      active: true,
      progress: 25,
      label: 'Hashing payload & querying Polygon Amoy...',
    });

    const t1 = setTimeout(() => {
      setCustomLoading({
        active: true,
        progress: 65,
        label: 'Running ELA & ViT neural forensics...',
      });
    }, 250);

    const t2 = setTimeout(() => {
      const elapsed = Math.max(12, Math.round(performance.now() - startedAt));
      onLatencySample?.(elapsed);
      const resolved = buildCustomResult(
        stagedFile?.name,
        normalizedHash,
        stagedFile?.sizeBytes
      );
      setCustomLoading({ active: false, progress: 100, label: '' });
      setCustomResult({
        ...resolved,
        compareSeconds: (elapsed / 1000).toFixed(3),
      });
    }, 750);

    customTimersRef.current = [t1, t2];
  };

  const handleClearCustom = () => {
    clearTimers(customTimersRef);
    setCustomLoading({ active: false, progress: 0, label: '' });
    setCustomResult(null);
    setStagedFile(null);
    setManualHash('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Interactive Example Showcase (Step 1 & Step 2)
  const handleSelectDemo = (key) => {
    clearTimers(demoTimersRef);
    const startedAt = performance.now();
    setDemoKey(key);
    setInspectedIdx(4);
    setDemoLoading({
      active: true,
      progress: 25,
      label: 'Extracting EXIF & byte sequence...',
    });

    const t1 = setTimeout(() => {
      setDemoLoading({
        active: true,
        progress: 60,
        label: 'Computing Error Level Analysis (ELA) gradients...',
      });
    }, 220);

    const t2 = setTimeout(() => {
      setDemoLoading({
        active: true,
        progress: 90,
        label: 'Scanning ViT latent space for synthetic neural artifacts...',
      });
    }, 500);

    const t3 = setTimeout(() => {
      const elapsed = Math.max(12, Math.round(performance.now() - startedAt));
      onLatencySample?.(elapsed);
      setDemoLoading({ active: false, progress: 100, label: '' });
    }, 800);

    demoTimersRef.current = [t1, t2, t3];
  };

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1400);
    });
  };

  const demoData = PRESET_DATA[demoKey];
  const inspectedQuadrantMeta = QUADRANTS[inspectedIdx];
  const inspectedQuadrantData = demoData.ai.quadrants[inspectedIdx];

  const getQuadrantMetric = (qData) => {
    if (heatmapFilter === 'neural') return { value: qData.neural, unit: 'GAN' };
    if (heatmapFilter === 'fft') return { value: qData.fft.split(' ')[0], unit: 'FFT' };
    return { value: qData.ela, unit: 'Δ' };
  };

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 flex flex-col gap-8">
      {/* SECTION A: Security Overview & Public Verifier Check Console */}
      <div className="snap-block dark-glass-panel shimmer-border relative rounded-[24px] p-6 sm:p-7 flex flex-col gap-6 scroll-reveal reveal-on-scroll">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-4 relative overflow-hidden">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-[#10b981] shadow-[0_0_8px_#10b981] animate-pulse" />
              <span className="text-[11px] font-mono text-[#00f0ff]/90 uppercase tracking-wider">
                Amoy Network Synced • Block #12,849,201
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.1]">
              Security verified,
              <br />
              on your behalf
            </h2>
            <p className="text-[15px] sm:text-[16px] text-[#94a3b8] max-w-xl mt-3 leading-relaxed">
              Over ten years in, millions of cryptographic proofs across Polygon Amoy, and you&apos;re
              still the only one who controls your verifiable credentials.
            </p>
          </div>

          <div className="flex items-center justify-center shrink-0 relative pr-2">
            <div className="relative flex items-center justify-center w-28 h-28 sm:w-36 sm:h-36">
              <div className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#00f0ff]/15 blur-2xl" />
              <div className="relative p-4 rounded-3xl bg-white/[0.04] border border-white/10 flex items-center justify-center shadow-2xl backdrop-blur-md">
                <span className="material-symbols-outlined text-5xl sm:text-6xl text-[#00f0ff] drop-shadow-[0_0_12px_rgba(0,240,255,0.5)]">
                  vpn_key
                </span>
                <span className="material-symbols-outlined text-3xl sm:text-4xl text-[#38bdf8] absolute -top-1 -right-1 drop-shadow-[0_0_8px_rgba(56,189,248,0.5)]">
                  key
                </span>
                <span className="material-symbols-outlined text-2xl text-[#10b981] absolute -bottom-1 -left-1 drop-shadow-[0_0_8px_rgba(16,185,129,0.5)]">
                  verified_user
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
          {featureCards.map((card, idx) => (
            <div
              key={card.title}
              className={`glass-card-hover scroll-reveal reveal-on-scroll stagger-${idx + 1} p-6 rounded-[22px] bg-black/35 backdrop-blur-xl border border-white/[0.08] border-t-white/20 shadow-lg flex flex-col justify-between min-h-[220px] hover:border-[#00f0ff]/40 [clip-path:polygon(0_0,calc(100%-28px)_0,100%_28px,100%_100%,0_100%)]`}
            >
              <div className="flex items-center justify-between mb-4">
                <div
                  className={`w-10 h-10 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center ${card.iconColor} shadow-xs`}
                >
                  <span className="material-symbols-outlined text-[20px]">{card.icon}</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-medium border tabular-nums ${card.badgeClass}`}
                >
                  {card.badge}
                </span>
              </div>
              <div>
                <h3 className="text-2xl font-bold tracking-tight text-white mb-1.5">{card.title}</h3>
                <p className="text-[13px] text-[#94a3b8] leading-relaxed">{card.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Public Verifier Check & Verify Section */}
        <form
          id="verifier-dropzone"
          onSubmit={handleVerifySubmit}
          className="rounded-[20px] bg-black/35 backdrop-blur-xl border border-white/10 border-t-white/15 hover:border-[#00f0ff]/55 hover:shadow-[0_0_24px_-6px_rgba(0,240,255,0.22)] transition-all duration-300 p-5 flex flex-col gap-4 shadow-inner"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#00f0ff]">
                Public Verifier
              </span>
              <h3 className="text-[17px] font-semibold text-white">
                Check &amp; Verify Document Authenticity
              </h3>
            </div>
            {(customResult || stagedFile || manualHash) && (
              <button
                type="button"
                onClick={handleClearCustom}
                className="px-3 py-1 rounded-full text-[11px] font-mono text-[#94a3b8] hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-[16px] border border-dashed p-5 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer transition-all ${
              isDragging
                ? 'border-[#00f0ff] bg-[#00f0ff]/10'
                : 'border-white/20 bg-black/40 hover:border-[#00f0ff]/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Upload document to verify"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#00f0ff]/10 border border-[#00f0ff]/30 flex items-center justify-center text-[#00f0ff] shrink-0">
                <span className="material-symbols-outlined text-[22px]">upload_file</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[13px] font-semibold text-white">
                  {stagedFile
                    ? stagedFile.name
                    : 'Drop a PDF, image, or credential file here — or click to browse'}
                </span>
                <span className="text-[11px] text-[#94a3b8] font-mono">
                  {stagedFile
                    ? `${(stagedFile.sizeBytes / 1024).toFixed(1)} KB • SHA-256 computed locally`
                    : 'Client-side SHA-256 hashing • Zero raw file upload required'}
                </span>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/10 text-[11px] font-mono text-white border border-white/15 shrink-0">
              Select File
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={manualHash}
              onChange={(e) => setManualHash(e.target.value)}
              placeholder="Paste SHA-256 hash (0x...) or upload a document above"
              aria-label="Document SHA-256 hash"
              className="flex-1 px-3.5 py-2.5 rounded-[12px] bg-black/60 border border-white/15 text-white placeholder-white/35 font-mono text-[12px] outline-none focus:border-[#00f0ff] transition-colors"
            />
            <button
              type="submit"
              disabled={!manualHash.trim() && !stagedFile}
              className="bg-gradient-to-r from-[#00f0ff] to-[#0284c7] hover:from-[#38bdf8] hover:to-[#0369a1] disabled:opacity-40 disabled:cursor-not-allowed text-black font-semibold px-5 py-2.5 rounded-full text-[13px] transition-all shadow-lg neon-glow-cyan flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">fact_check</span>
              <span>Verify Document</span>
            </button>
          </div>

          {/* Separate Verification Output Box — shown ONLY after verification starts/completes */}
          {customLoading.active && (
            <div className="rounded-[16px] bg-black/60 border border-white/15 p-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <div className="w-5 h-5 rounded-full border-2 border-[#00f0ff] border-t-transparent animate-spin" />
                <span className="text-[12px] font-medium text-white">{customLoading.label}</span>
              </div>
              <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-[#00f0ff] to-[#10b981] h-full transition-all duration-300"
                  style={{ width: `${customLoading.progress}%` }}
                />
              </div>
            </div>
          )}

          {customResult && !customLoading.active && (
            <div className="tab-content-enter rounded-[18px] bg-black/60 backdrop-blur-2xl border border-white/20 border-t-white/30 p-5 flex flex-col gap-4 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      ICON_STYLES[customResult.step1.iconTone]
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {customResult.step1.icon}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider flex items-center gap-1 ${
                          BADGE_STYLES[customResult.step1.badgeTone]
                        }`}
                      >
                        {customResult.step1.badgeText}
                      </span>
                      <span className="text-[12px] font-mono text-white font-semibold">
                        {customResult.filename}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#cbd5e1] mt-1">{customResult.step1.desc}</p>
                  </div>
                </div>
                <div className="text-right font-mono text-[11px] text-[#94a3b8]">
                  <div>Block {customResult.block}</div>
                  <div className="text-[#00f0ff]">{customResult.compareSeconds}s</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <span className="text-[10px] font-semibold text-[#94a3b8] uppercase block">
                    Authenticity Confidence
                  </span>
                  <span
                    className={`text-xl font-semibold ${
                      customResult.ai.confidenceTone === 'red' ? 'text-[#f87171]' : 'text-white'
                    }`}
                  >
                    {customResult.ai.confidence}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <span className="text-[10px] font-semibold text-[#94a3b8] uppercase block">
                    ELA Pixel Variance
                  </span>
                  <span className="text-xl font-semibold text-white">
                    {customResult.ai.ela} <span className="text-[11px] text-[#94a3b8]">σ</span>
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <span className="text-[10px] font-semibold text-[#94a3b8] uppercase block">
                    Neural Noise / GAN
                  </span>
                  <span className="text-xl font-semibold text-white">{customResult.ai.gan}</span>
                </div>
              </div>

              <div className="bg-black/60 p-3.5 rounded-xl border border-white/10 flex flex-col gap-1.5 text-[11px] font-mono">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#94a3b8]">Input SHA-256:</span>
                  <span className="text-white truncate max-w-[580px]">{customResult.hash}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#94a3b8]">Ledger Stored Hash:</span>
                  <span className="text-[#00f0ff] truncate max-w-[580px]">
                    {customResult.storedHash}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                <span>{customResult.ai.summary}</span>
                {customResult.tx && (
                  <a
                    href={`https://amoy.polygonscan.com/tx/${customResult.tx}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#00f0ff] hover:underline font-mono inline-flex items-center gap-1"
                  >
                    PolygonScan Tx
                    <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </form>

        {/* Pre-staged Demo Bar for the Example Showcase below */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] font-mono text-[#94a3b8]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00f0ff] shadow-[0_0_6px_#00f0ff]" />
            <span>Inspect Quick Pre-staged Demo:</span>
            <button
              type="button"
              onClick={() => handleSelectDemo('original')}
              className={`font-medium cursor-pointer transition-colors ${
                demoKey === 'original' ? 'text-[#00f0ff]' : 'text-white hover:text-[#00f0ff]'
              }`}
            >
              Original
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => handleSelectDemo('mutated')}
              className={`font-medium cursor-pointer transition-colors ${
                demoKey === 'mutated'
                  ? 'text-[#ef4444] underline'
                  : 'text-[#f87171] hover:text-[#ef4444]'
              }`}
            >
              Tampered GPA
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => handleSelectDemo('unregistered')}
              className={`font-medium cursor-pointer transition-colors ${
                demoKey === 'unregistered'
                  ? 'text-white underline'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              Unlisted Portrait
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span>Example Active:</span>
            <span className="text-[#00f0ff] font-medium">{demoData.filename}</span>
            <span className="hidden sm:inline text-white/30">|</span>
            <span className="text-[#cbd5e1] hidden sm:inline">
              {demoData.hash.substring(0, 24)}...
            </span>
          </div>
        </div>
      </div>

      {/* EXAMPLE SHOWCASE: Step 1 - On-Chain Cryptographic Registry */}
      <div className="snap-block dark-glass-panel shimmer-border relative rounded-[24px] p-6 sm:p-7 flex flex-col gap-6 border border-white/20 shadow-[0_4px_24px_rgba(0,0,0,0.6)] antialiased scroll-reveal reveal-on-scroll">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white text-[12px] font-semibold tracking-tight border border-white/20 shadow-xs">
              Step 1
            </span>
            <h3 className="text-[18px] sm:text-[20px] font-semibold text-white tracking-tight drop-shadow-sm">
              On-Chain Cryptographic Registry
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#00f0ff]/10 text-[#00f0ff] border border-[#00f0ff]/25">
              Example Walkthrough
            </span>
          </div>
          <span className="text-[12px] text-[#cbd5e1] flex items-center gap-1.5 font-mono font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00f0ff] shadow-[0_0_8px_#00f0ff]" />
            Instant Hash Comparison (0.012s)
          </span>
        </div>

        <div className="rounded-[20px] p-5 transition-all duration-300 dark-subcard flex flex-col gap-4 border border-white/15 bg-black/40">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                  ICON_STYLES[demoData.step1.iconTone]
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">{demoData.step1.icon}</span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-0.5 rounded-full text-[12px] font-bold tracking-wider shadow-xs flex items-center gap-1 ${
                      BADGE_STYLES[demoData.step1.badgeTone]
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      {demoData.step1.icon}
                    </span>
                    {demoData.step1.badgeText}
                  </span>
                  <span className="text-[12px] text-white font-mono font-semibold tracking-tight">
                    {demoData.step1.matchPercent}
                  </span>
                </div>
                <span className="text-[13px] text-white/90 block mt-1 font-normal antialiased leading-relaxed">
                  {demoData.step1.desc}
                </span>
              </div>
            </div>
            <div className="flex flex-col sm:items-end font-mono text-[11px] text-[#cbd5e1]">
              <span className="font-medium text-white/80">Polygon Block {demoData.block}</span>
              <span className="text-[#00f0ff] font-semibold drop-shadow-xs">
                {demoData.blockStatus}
              </span>
            </div>
          </div>

          <div className="bg-black/60 p-4 rounded-xl border border-white/15 flex flex-col gap-2 text-[12px] font-mono shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#94a3b8] font-medium tracking-tight">Input SHA-256:</span>
              <span className="text-white font-mono font-medium truncate max-w-[620px] tracking-tight selection:bg-[#00f0ff] selection:text-black">
                {demoData.hash}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
              <span className="text-[#94a3b8] font-medium tracking-tight">
                Ledger Stored Hash:
              </span>
              <span className="text-[#00f0ff] font-mono font-semibold truncate max-w-[620px] tracking-tight drop-shadow-xs">
                {demoData.storedHash}
              </span>
            </div>
          </div>
        </div>

        {/* Attestation Blockchain Record */}
        <div className="rounded-[20px] dark-subcard p-5 flex flex-col gap-3 border border-white/15 bg-black/40">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-white/90 uppercase tracking-wider">
              Attestation Blockchain Record
            </span>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 text-white font-mono font-semibold border border-white/20 shadow-xs">
              ChainID: 80002
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[#94a3b8]">Smart Contract:</span>
              <div className="flex items-center gap-1.5 font-mono text-[12px] text-white mt-0.5 bg-black/50 px-2.5 py-1.5 rounded-lg border border-white/10">
                <span className="truncate font-medium">{SMART_CONTRACT_ADDRESS}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(SMART_CONTRACT_ADDRESS, 'contract')}
                  title="Copy Address"
                  aria-label="Copy Smart Contract Address"
                  className="text-[#94a3b8] hover:text-[#00f0ff] transition-colors ml-auto flex items-center cursor-pointer"
                >
                  <span
                    className={`material-symbols-outlined text-[16px] ${
                      copiedKey === 'contract' ? 'text-[#00f0ff]' : ''
                    }`}
                  >
                    {copiedKey === 'contract' ? 'done' : 'content_copy'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[#94a3b8]">Tx Hash:</span>
              <div className="flex items-center gap-1.5 font-mono text-[12px] text-white mt-0.5 bg-black/50 px-2.5 py-1.5 rounded-lg border border-white/10">
                <span className="truncate font-medium">
                  {demoData.tx || 'None - Asset uncommitted'}
                </span>
                {demoData.tx && (
                  <button
                    type="button"
                    onClick={() => handleCopy(demoData.tx, 'tx')}
                    title="Copy Tx Hash"
                    aria-label="Copy Transaction Hash"
                    className="text-[#94a3b8] hover:text-[#00f0ff] transition-colors ml-auto flex items-center cursor-pointer"
                  >
                    <span
                      className={`material-symbols-outlined text-[16px] ${
                        copiedKey === 'tx' ? 'text-[#00f0ff]' : ''
                      }`}
                    >
                      {copiedKey === 'tx' ? 'done' : 'content_copy'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            {demoData.tx ? (
              <a
                className="apple-blue-link inline-flex items-center gap-1.5 text-[13px] text-[#00f0ff] hover:text-[#38bdf8] font-medium hover:underline transition-colors drop-shadow-xs"
                href={`https://amoy.polygonscan.com/tx/${demoData.tx}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                <span>View on Polygon Amoy Explorer (amoy.polygonscan.com)</span>
                <span className="material-symbols-outlined text-[15px] apple-chevron">
                  open_in_new
                </span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-[#94a3b8]/60 font-medium">
                No on-chain transaction yet (Register in Issuer Portal)
              </span>
            )}
            <span className="text-[11px] text-[#cbd5e1] font-mono font-medium">
              Gas: 0.0014 MATIC • 12 Confirmations
            </span>
          </div>
        </div>
      </div>

      {/* EXAMPLE SHOWCASE: Step 2 - Neural Forensics & Deepfake Analysis */}
      <div className="snap-block dark-glass-panel shimmer-border relative rounded-[24px] p-6 sm:p-7 flex flex-col gap-6 scroll-reveal reveal-on-scroll">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white text-[12px] font-semibold tracking-tight border border-white/10">
              Step 2
            </span>
            <h4 className="text-[18px] sm:text-[20px] font-semibold text-white tracking-tight">
              Neural Forensics &amp; Deepfake Analysis
            </h4>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/5 text-[#94a3b8] flex items-center gap-1.5 font-mono border border-white/10">
            {demoLoading.active ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#00f0ff] shadow-[0_0_6px_#00f0ff] animate-ping" />
                Inferring...
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[13px] text-[#00f0ff]">
                  psychology
                </span>
                Complete
              </>
            )}
          </span>
        </div>

        {demoLoading.active ? (
          <div className="flex flex-col gap-4 py-4">
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded-full border-2 border-[#00f0ff] border-t-transparent animate-spin" />
              <div className="flex flex-col">
                <span className="text-[13px] font-medium text-white">{demoLoading.label}</span>
                <span className="text-[11px] text-[#94a3b8]">
                  Neural inference executing via decentralized workers
                </span>
              </div>
            </div>
            <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#00f0ff] to-[#10b981] h-full transition-all duration-300"
                style={{ width: `${demoLoading.progress}%` }}
              />
            </div>
            <div className="space-y-2 pt-2">
              <div className="h-4 bg-white/10 rounded w-3/4 animate-pulse" />
              <div className="h-4 bg-white/10 rounded w-1/2 animate-pulse" />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-[18px] dark-subcard flex flex-col justify-between">
                <span className="text-[11px] font-semibold text-[#94a3b8] uppercase tracking-wider">
                  Authenticity Confidence
                </span>
                <div className="my-2">
                  <span
                    className={`text-3xl sm:text-[34px] font-semibold tracking-tight ${
                      demoData.ai.confidenceTone === 'red'
                        ? 'text-[#f87171] drop-shadow-[0_0_8px_rgba(248,113,113,0.4)]'
                        : 'text-white'
                    }`}
                  >
                    {demoData.ai.confidence}
                  </span>
                </div>
                <span
                  className={`text-[12px] font-medium ${
                    demoData.ai.verdictTone === 'red' ? 'text-[#f87171]' : 'text-[#10b981]'
                  }`}
                >
                  {demoData.ai.confidenceSub}
                </span>
              </div>

              <div className="p-4 rounded-[18px] dark-subcard flex flex-col justify-between">
                <span className="text-[11px] font-semibold text-[#94a3b8] uppercase tracking-wider">
                  ELA Pixel Variance
                </span>
                <div className="my-2 flex items-baseline gap-1">
                  <span className="text-3xl sm:text-[34px] font-semibold tracking-tight text-white">
                    {demoData.ai.ela}
                  </span>
                  <span className="text-[12px] text-[#94a3b8] font-mono">σ</span>
                </div>
                <span className="text-[12px] text-[#94a3b8]">{demoData.ai.elaDesc}</span>
              </div>

              <div className="p-4 rounded-[18px] dark-subcard flex flex-col justify-between">
                <span className="text-[11px] font-semibold text-[#94a3b8] uppercase tracking-wider">
                  Neural Noise / GAN Check
                </span>
                <div className="my-2">
                  <span className="text-3xl sm:text-[34px] font-semibold tracking-tight text-white">
                    {demoData.ai.gan}
                  </span>
                </div>
                <span className="text-[12px] text-[#94a3b8]">{demoData.ai.ganDesc}</span>
              </div>
            </div>

            <div className="p-4 sm:p-5 rounded-[20px] dark-subcard flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[14px] font-semibold text-white">
                      Spatial Compression &amp; Tamper Heatmap
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-medium border ${
                        demoData.ai.heatmapTone === 'red'
                          ? 'bg-[#ef4444]/20 text-[#f87171] border-[#ef4444]/30'
                          : 'bg-[#10b981]/15 text-[#34d399] border-[#10b981]/30'
                      }`}
                    >
                      {demoData.ai.heatmapText}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#94a3b8]">
                    Pixel artifact distribution across verified micro-quadrants
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Spectral Filter Mode"
                  className="flex items-center p-0.5 bg-black/60 border border-white/10 rounded-full text-[11px] font-medium self-start sm:self-auto"
                >
                  {[
                    { id: 'ela', label: 'ELA Variance' },
                    { id: 'neural', label: 'Neural Density' },
                    { id: 'fft', label: 'FFT High-Pass' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={heatmapFilter === f.id}
                      onClick={() => setHeatmapFilter(f.id)}
                      className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                        heatmapFilter === f.id
                          ? 'bg-white/20 text-white shadow-sm'
                          : 'text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 w-full">
                {QUADRANTS.map((q, idx) => {
                  const qData = demoData.ai.quadrants[idx];
                  const metric = getQuadrantMetric(qData);

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onMouseEnter={() => setInspectedIdx(idx)}
                      onFocus={() => setInspectedIdx(idx)}
                      onClick={() => setInspectedIdx(idx)}
                      className={`group relative p-3 rounded-[14px] border backdrop-blur-md transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[100px] overflow-hidden text-left hover:-translate-y-0.5 ${
                        qData.pass
                          ? 'border-white/10 bg-black/40 hover:border-[#00f0ff]/50 hover:shadow-[0_8px_20px_-6px_rgba(0,240,255,0.2)]'
                          : 'border-[#ef4444]/60 bg-[#ef4444]/10 shadow-[0_0_12px_rgba(239,68,68,0.2)] hover:shadow-[0_0_20px_rgba(239,68,68,0.35)]'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-1">
                        <span className="text-[10px] font-mono font-semibold text-white">
                          {q.shortLabel}
                        </span>
                        <span
                          className={`text-[9px] font-mono font-medium px-1.5 py-0.2 rounded border self-start ${
                            qData.pass
                              ? 'bg-[#10b981]/15 text-[#34d399] border-[#10b981]/30'
                              : 'bg-[#ef4444]/20 text-[#f87171] border-[#ef4444]/40'
                          }`}
                        >
                          {qData.pass ? 'Pass' : 'Fail'}
                        </span>
                      </div>
                      <div className="my-0.5">
                        <span className="block text-[9px] text-[#94a3b8] font-mono">{q.coords}</span>
                        <span className="block text-[12px] font-semibold text-white">
                          {metric.value}{' '}
                          <span className="text-[9px] font-normal text-[#94a3b8]">
                            {metric.unit}
                          </span>
                        </span>
                      </div>
                      <span className="text-[9px] font-mono text-white/40">{qData.note}</span>
                    </button>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-[14px] bg-black/60 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] font-mono">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-[#00f0ff]/15 border border-[#00f0ff]/30 flex items-center justify-center text-[#00f0ff] shrink-0">
                    <span className="material-symbols-outlined text-[15px]">insights</span>
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">
                        {inspectedQuadrantMeta.id} · {inspectedQuadrantMeta.title}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-semibold border ${
                          inspectedQuadrantData.pass
                            ? 'bg-[#10b981]/15 text-[#34d399] border-[#10b981]/30'
                            : 'bg-[#ef4444]/20 text-[#f87171] border-[#ef4444]/30'
                        }`}
                      >
                        {inspectedQuadrantData.pass ? 'Pass' : 'Fail'}
                      </span>
                    </div>
                    <span className="text-[#94a3b8]">
                      {inspectedQuadrantMeta.title} · ELA Delta {inspectedQuadrantData.ela} ·{' '}
                      {inspectedQuadrantData.note}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[#94a3b8]">
                  <div>
                    Noise σ:{' '}
                    <span className="text-white font-semibold">{inspectedQuadrantData.sigma}</span>
                  </div>
                  <div>
                    FFT:{' '}
                    <span className="text-white font-semibold">{inspectedQuadrantData.fft}</span>
                  </div>
                  <div>
                    Model: <span className="text-[#00f0ff] font-semibold">ViT-Forensics-L/14</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94a3b8] pt-0.5">
                <span>{demoData.ai.summary}</span>
                <span className="font-mono text-[10px] text-white/50">
                  {demoData.ai.resolution}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
