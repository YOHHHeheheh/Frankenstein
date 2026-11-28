import { useState, useRef } from 'react';
import {
  PRESET_DATA,
  SMART_CONTRACT_ADDRESS,
  computeSha256Hex,
} from '../data/presets';
import { verifyMedia } from '../api/client';

const BADGE_STYLES = {
  emerald: 'text-[#7cff2b] bg-[#7cff2b]/10 border-[#7cff2b]/25',
  red: 'text-[#f87171] bg-[#ef4444]/10 border-[#ef4444]/25',
  neutral: 'text-[#cbd5e1] bg-white/[0.05] border-white/10',
};

export default function PublicVerifier({
  onLatencySample,
  mintedRegistry,
}) {
  const [stagedFileObj, setStagedFileObj] = useState(null);
  const [stagedFile, setStagedFile] = useState(null);
  const [manualHash, setManualHash] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [customResult, setCustomResult] = useState(null);
  const [customError, setCustomError] = useState(null);
  const [customLoading, setCustomLoading] = useState({ active: false, progress: 0, label: '' });

  const fileInputRef = useRef(null);
  const customTimersRef = useRef([]);

  const clearTimers = (ref) => {
    ref.current.forEach((id) => clearTimeout(id));
    ref.current = [];
  };

  const handleFileSelected = async (file) => {
    if (!file) return;
    setCustomError(null);
    setStagedFileObj(file);
    const buffer = await file.arrayBuffer();
    const sha256 = await computeSha256Hex(buffer);
    setStagedFile({
      name: file.name,
      sizeBytes: file.size,
      hash: sha256,
    });
    setManualHash(sha256);
  };

  const handleLoadSample = async (filename) => {
    try {
      setCustomError(null);
      const res = await fetch(`/examples/${filename}`);
      if (!res.ok) throw new Error(`Could not load sample ${filename}`);
      const blob = await res.blob();
      const file = new File([blob], filename, { type: blob.type || 'image/png' });
      await handleFileSelected(file);
    } catch (err) {
      setCustomError(err.message);
    }
  };

  const mapBackendVerifyResponse = (res) => {
    const ai = res.ai_check || {};
    const chain = res.blockchain || {};
    const isExact = res.status === 'EXACT_MATCH';
    const isVisual = res.status === 'POSSIBLE_VISUAL_MATCH';

    const badgeText = isExact
      ? 'EXACT MATCH'
      : isVisual
        ? 'POSSIBLE VISUAL MATCH'
        : 'UNREGISTERED';
    const badgeTone = isExact ? 'emerald' : isVisual ? 'red' : 'neutral';

    const riskScore = ai.risk_score ?? ai.tamper_score;
    const riskDisplay =
      typeof riskScore === 'number' ? `${riskScore}/100` : ai.verdict || 'N/A';

    return {
      filename: res.filename || stagedFile?.name || 'uploaded_asset',
      hash: res.sha256.startsWith('0x') ? res.sha256 : `0x${res.sha256}`,
      storedHash: res.matched_sha256
        ? res.matched_sha256.startsWith('0x')
          ? res.matched_sha256
          : `0x${res.matched_sha256}`
        : '0x0000000000000000000000000000000000000000',
      phash: res.phash,
      matchedIssuer: res.matched_issuer,
      cacheHit: Boolean(res.cache_hit),
      block: chain.block ? `#${chain.block}` : isExact ? 'On-Chain' : 'N/A',
      tx: chain.tx_hash || chain.txHash || null,
      polygonscan: chain.polygonscan || null,
      compareSeconds: ((res.processing_time_ms || 0) / 1000).toFixed(3),
      step1: {
        badgeText,
        badgeTone,
        desc: res.message,
      },
      ai: {
        confidence:
          res.similarity_percent != null
            ? `${res.similarity_percent}%`
            : isExact
              ? '100%'
              : riskDisplay,
        confidenceTone: isVisual ? 'red' : 'white',
        metric1Label:
          res.similarity_percent != null ? 'Visual / Hash Match' : 'AI Risk Score',
        ela:
          res.hamming_distance != null
            ? `${res.hamming_distance} bits`
            : ai.assessment || 'N/A',
        metric2Label:
          res.hamming_distance != null ? 'pHash Distance' : 'AI Assessment',
        gan: ai.verdict || (ai.skipped_via_cache ? 'CACHED' : ai.mode || 'N/A'),
        metric3Label: 'Forensic Check',
        summary:
          ai.message ||
          (Array.isArray(ai.flags) && ai.flags.length > 0
            ? `Flags: ${ai.flags.join(', ')}`
            : res.message),
      },
    };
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
        tx: mintedMatch ? mintedMatch.tx : base.tx,
        ai: {
          ...base.ai,
          summary: mintedMatch
            ? `Verified against minted Polygon Amoy attestation (${mintedMatch.org}).`
            : base.ai.summary,
        },
      };
    }

    const baseUnreg = PRESET_DATA.unregistered;
    const sizeKb = sizeBytes ? `${(sizeBytes / 1024).toFixed(1)} KB` : 'Hash-only check';
    return {
      ...baseUnreg,
      filename: filename || 'manual_sha256_lookup.bin',
      hash: normalizedHash,
      ai: {
        ...baseUnreg.ai,
        summary: `Local SHA-256 lookup (${sizeKb}). Upload the file above to run backend pHash, AI, and on-chain checks.`,
      },
    };
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    const targetHash = (manualHash || stagedFile?.hash || '').trim();
    if (!targetHash && !stagedFileObj) return;

    clearTimers(customTimersRef);
    setCustomError(null);
    setCustomResult(null);

    if (stagedFileObj) {
      setCustomLoading({
        active: true,
        progress: 40,
        label: 'Checking SHA-256, pHash, AI forensics, and Polygon Amoy...',
      });
      try {
        const res = await verifyMedia(stagedFileObj);
        onLatencySample?.(res.clientLatencyMs);
        setCustomLoading({ active: false, progress: 100, label: '' });
        setCustomResult(mapBackendVerifyResponse(res));
      } catch (err) {
        setCustomLoading({ active: false, progress: 0, label: '' });
        setCustomError(err.message || 'Verification request failed.');
      }
      return;
    }

    const normalizedHash = targetHash.startsWith('0x') ? targetHash : `0x${targetHash}`;
    const startedAt = performance.now();
    setCustomLoading({
      active: true,
      progress: 50,
      label: 'Checking local SHA-256 registry...',
    });

    const t1 = setTimeout(() => {
      const elapsed = Math.max(12, Math.round(performance.now() - startedAt));
      onLatencySample?.(elapsed);
      const resolved = buildCustomResult(null, normalizedHash, null);
      setCustomLoading({ active: false, progress: 100, label: '' });
      setCustomResult({
        ...resolved,
        compareSeconds: (elapsed / 1000).toFixed(3),
      });
    }, 250);

    customTimersRef.current = [t1];
  };

  const handleClearCustom = () => {
    clearTimers(customTimersRef);
    setCustomLoading({ active: false, progress: 0, label: '' });
    setCustomError(null);
    setCustomResult(null);
    setStagedFileObj(null);
    setStagedFile(null);
    setManualHash('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 flex flex-col gap-10">
      {/* Minimalist Verification Surface */}
      <form
        id="verifier-dropzone"
        onSubmit={handleVerifySubmit}
        className="rounded-2xl bg-white/[0.02] border border-white/[0.08] p-6 sm:p-8 flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
              Verify Document
            </h2>
            <p className="text-[13px] text-[#889288] mt-0.5">
              Upload a file or paste a SHA-256 digest to check on-chain provenance.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {(customResult || stagedFile || manualHash) && (
              <button
                type="button"
                onClick={handleClearCustom}
                className="text-[12px] font-mono text-[#889288] hover:text-white transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
            <a
              href={`https://amoy.polygonscan.com/address/${SMART_CONTRACT_ADDRESS}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 text-[12px] font-mono text-[#889288] hover:text-[#7cff2b] transition-colors"
            >
              <span>Contract</span>
              <span className="material-symbols-outlined text-[13px]">open_in_new</span>
            </a>
          </div>
        </div>

        {/* Clean Dropzone */}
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
          className={`rounded-xl border border-dashed p-5 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer transition-colors ${
            isDragging
              ? 'border-[#7cff2b] bg-[#7cff2b]/[0.04]'
              : 'border-white/[0.12] bg-black/30 hover:border-white/25'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            aria-label="Upload document to verify"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[20px] text-[#7cff2b]">
              upload_file
            </span>
            <div className="flex flex-col">
              <span className="text-[13px] font-medium text-white">
                {stagedFile
                  ? stagedFile.name
                  : 'Drop an image, PDF, or credential — or click to browse'}
              </span>
              <span className="text-[11px] text-[#889288] font-mono">
                {stagedFile
                  ? `${(stagedFile.sizeBytes / 1024).toFixed(1)} KB`
                  : 'SHA-256 + pHash + Local AI'}
              </span>
            </div>
          </div>
          <span className="text-[11px] font-mono text-[#cbd5e1] px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/[0.08] shrink-0">
            Browse
          </span>
        </div>

        {/* Sample Loaders */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#889288]">
          <span>Samples:</span>
          {[
            { file: 'certificate_authentic.png', label: 'Authentic Certificate' },
            { file: 'certificate_tampered.png', label: 'Edited Certificate (Fake GPA)' },
            { file: 'unrelated_checkerboard.png', label: 'Unrelated Asset' },
          ].map((sample) => (
            <button
              key={sample.file}
              type="button"
              onClick={() => handleLoadSample(sample.file)}
              className="px-2.5 py-1 rounded-md bg-white/[0.03] hover:bg-white/[0.08] text-[#cbd5e1] hover:text-white border border-white/[0.08] transition-colors cursor-pointer"
            >
              {sample.label}
            </button>
          ))}
        </div>

        {/* Hash Input + Verify */}
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={manualHash}
            onChange={(e) => setManualHash(e.target.value)}
            placeholder="0x... SHA-256 hash"
            aria-label="Document SHA-256 hash"
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-white placeholder-white/25 font-mono text-[12px] outline-none focus:border-[#7cff2b]/50 transition-colors"
          />
          <button
            type="submit"
            disabled={!manualHash.trim() && !stagedFile}
            className="bg-[#7cff2b] hover:bg-[#93ff52] disabled:opacity-40 disabled:cursor-not-allowed text-black font-semibold px-6 py-2.5 rounded-lg text-[13px] transition-colors cursor-pointer shrink-0"
          >
            Verify Document
          </button>
        </div>

        {/* Loading */}
        {customLoading.active && (
          <div className="pt-2 flex items-center gap-3 text-[12px] text-[#cbd5e1]">
            <div className="w-4 h-4 rounded-full border-2 border-[#7cff2b] border-t-transparent animate-spin" />
            <span>{customLoading.label}</span>
          </div>
        )}

        {/* Error */}
        {customError && !customLoading.active && (
          <div className="p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/25 text-[#f87171] text-[12px]">
            {customError}
          </div>
        )}

        {/* Minimal Result Panel */}
        {customResult && !customLoading.active && (
          <div className="pt-5 mt-1 border-t border-white/[0.08] flex flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                      BADGE_STYLES[customResult.step1.badgeTone]
                    }`}
                  >
                    {customResult.step1.badgeText}
                  </span>
                  <span className="text-[13px] font-mono text-white">
                    {customResult.filename}
                  </span>
                </div>
                <p className="text-[12px] text-[#889288]">{customResult.step1.desc}</p>
              </div>
              <div className="text-right font-mono text-[11px] text-[#889288]">
                <div>
                  {customResult.cacheHit ? <span className="text-[#7cff2b]">Cache Hit • </span> : null}
                  {customResult.block}
                </div>
                <div className="text-[#cbd5e1]">{customResult.compareSeconds}s</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] rounded-xl border border-white/[0.08] bg-black/30">
              <div className="p-4">
                <span className="text-[11px] text-[#889288] block">
                  {customResult.ai.metric1Label || 'Match'}
                </span>
                <span
                  className={`text-lg font-semibold mt-0.5 block ${
                    customResult.ai.confidenceTone === 'red' ? 'text-[#f87171]' : 'text-white'
                  }`}
                >
                  {customResult.ai.confidence}
                </span>
              </div>
              <div className="p-4">
                <span className="text-[11px] text-[#889288] block">
                  {customResult.ai.metric2Label || 'pHash Distance'}
                </span>
                <span className="text-lg font-semibold text-white mt-0.5 block">
                  {customResult.ai.ela}
                </span>
              </div>
              <div className="p-4">
                <span className="text-[11px] text-[#889288] block">
                  {customResult.ai.metric3Label || 'Forensic Check'}
                </span>
                <span className="text-lg font-semibold text-white mt-0.5 block">
                  {customResult.ai.gan}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 text-[11px] font-mono text-[#889288]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Input SHA-256</span>
                <span className="text-white truncate max-w-[580px]">{customResult.hash}</span>
              </div>
              {customResult.phash && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Computed pHash</span>
                  <span className="text-white truncate max-w-[580px]">{customResult.phash}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Ledger Stored Hash</span>
                <span className="text-[#7cff2b] truncate max-w-[580px]">
                  {customResult.storedHash}
                </span>
              </div>
              {customResult.matchedIssuer && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Matched Issuer</span>
                  <span className="text-[#7cff2b] truncate max-w-[580px]">
                    {customResult.matchedIssuer}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#889288]">
              <span>{customResult.ai.summary}</span>
              {customResult.tx && !customResult.tx.startsWith('0xstub_') && (
                <a
                  href={customResult.polygonscan || `https://amoy.polygonscan.com/tx/${customResult.tx}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#7cff2b] hover:underline font-mono inline-flex items-center gap-1"
                >
                  PolygonScan Tx
                  <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                </a>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Clean Minimal 3-Column Spec Row (No heavy cards) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-white/[0.06] pt-8">
        {[
          {
            step: '01',
            title: 'In-RAM Fingerprinting',
            desc: 'Computes exact SHA-256 and 64-bit DCT pHash directly in memory without disk writes.',
          },
          {
            step: '02',
            title: 'Polygon Amoy Ledger',
            desc: 'Matches exact hashes in O(1) and scans registered pHashes via bitwise Hamming distance.',
          },
          {
            step: '03',
            title: 'Local AI Forensics',
            desc: 'Inspects EXIF metadata, OCR, and visual consistency locally with zero external API leaks.',
          },
        ].map((item) => (
          <div key={item.step} className="flex flex-col gap-1.5">
            <span className="text-[11px] font-mono text-[#7cff2b]">{item.step}</span>
            <h3 className="text-[14px] font-semibold text-white">{item.title}</h3>
            <p className="text-[12px] text-[#889288] leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
