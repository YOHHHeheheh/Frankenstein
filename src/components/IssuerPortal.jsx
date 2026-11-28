import { useState, useRef } from 'react';
import { INITIAL_RECENT_PROOFS, computeSha256Hex } from '../data/presets';
import { registerMedia } from '../api/client';

export default function IssuerPortal({ onProofMinted }) {
  const [title, setTitle] = useState('Stanford Medical Doctorate - Class of 2025 Attestation');
  const [org, setOrg] = useState('Stanford Registrar (did:ethr:amoy:0x71...)');
  const [signer, setSigner] = useState('0xA918c...02E1');
  const [selectedFileObj, setSelectedFileObj] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [recentProofs, setRecentProofs] = useState(INITIAL_RECENT_PROOFS);
  const [submitting, setSubmitting] = useState(false);
  const [mintedResult, setMintedResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileChange = async (file) => {
    if (!file) return;
    setErrorMsg(null);
    setSelectedFileObj(file);
    const buffer = await file.arrayBuffer();
    const hash = await computeSha256Hex(buffer);
    setSelectedFile({
      name: file.name,
      sizeLabel: `${(file.size / 1024).toFixed(1)} KB`,
      hash,
    });
  };

  const handleLoadSample = async (filename) => {
    try {
      setErrorMsg(null);
      const res = await fetch(`/examples/${filename}`);
      if (!res.ok) throw new Error(`Could not load sample ${filename}`);
      const blob = await res.blob();
      const file = new File([blob], filename, { type: blob.type || 'image/png' });
      await handleFileChange(file);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFileObj) {
      setErrorMsg('Please select a file to fingerprint and register on-chain.');
      return;
    }

    setErrorMsg(null);
    setMintedResult(null);
    setSubmitting(true);

    try {
      const res = await registerMedia(selectedFileObj, org || title);
      const txHash = res.blockchain?.tx_hash || res.blockchain?.txHash || null;
      const blockNum = res.blockchain?.block ? `#${res.blockchain.block}` : 'Pending';
      const displaySha = res.sha256.startsWith('0x') ? res.sha256 : `0x${res.sha256}`;
      const shortHash = `${displaySha.slice(0, 6)}...${displaySha.slice(-4)}`;

      setRecentProofs((prev) => [
        {
          title: title || res.filename || 'Registered Asset',
          time: 'Just now',
          hash: shortHash,
          status: res.status === 'ALREADY_REGISTERED' ? 'Already Registered' : 'Confirmed',
        },
        ...prev.slice(0, 4),
      ]);

      onProofMinted?.({
        title: title || res.filename,
        org: res.issuer_name || org,
        hash: displaySha,
        tx: txHash,
        block: blockNum,
      });

      setMintedResult({
        ...res,
        txHash,
        blockNum,
        displaySha,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to register asset with backend.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Clean Form */}
        <div className="lg:col-span-7 rounded-2xl bg-white/[0.02] border border-white/[0.08] p-6 sm:p-8 flex flex-col gap-5">
          <div>
            <h3 className="text-xl font-semibold tracking-tight text-white">
              Register Proof on Polygon Amoy
            </h3>
            <p className="text-[13px] text-[#889288] mt-1">
              Commit canonical SHA-256 &amp; pHash fingerprints to the immutable registry.
            </p>
          </div>

          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-medium text-[#cbd5e1]" htmlFor="issuer-title">
                Credential or Asset Title
              </label>
              <input
                id="issuer-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-white text-[13px] outline-none focus:border-[#7cff2b]/50 transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-medium text-[#cbd5e1]" htmlFor="issuer-org">
                  Issuing Organization (DID)
                </label>
                <input
                  id="issuer-org"
                  type="text"
                  required
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-white text-[13px] outline-none focus:border-[#7cff2b]/50 transition-colors"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-medium text-[#cbd5e1]" htmlFor="issuer-signer">
                  Signer Public Key
                </label>
                <input
                  id="issuer-signer"
                  type="text"
                  required
                  value={signer}
                  onChange={(e) => setSigner(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-white text-[13px] outline-none focus:border-[#7cff2b]/50 transition-colors"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-medium text-[#cbd5e1]">
                File Ingestion
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-4 rounded-xl bg-black/30 hover:bg-black/50 border border-dashed border-white/[0.12] hover:border-white/25 flex items-center justify-between transition-colors cursor-pointer text-left"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="Select file to hash and mint"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
                <div className="flex items-center gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[20px] text-[#7cff2b] shrink-0">
                    cloud_upload
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[13px] font-medium text-white truncate">
                      {selectedFile ? selectedFile.name : 'Click to select a file to register'}
                    </span>
                    <span className="text-[11px] text-[#889288] font-mono truncate">
                      {selectedFile
                        ? `${selectedFile.hash.slice(0, 14)}...${selectedFile.hash.slice(-6)} (${selectedFile.sizeLabel})`
                        : 'PNG, JPG, PDF, or binary'}
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[#cbd5e1] px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/[0.08] shrink-0">
                  Browse
                </span>
              </button>

              <div className="flex items-center gap-2 text-[11px] font-mono text-[#889288]">
                <span>Sample:</span>
                <button
                  type="button"
                  onClick={() => handleLoadSample('certificate_authentic.png')}
                  className="px-2.5 py-0.5 rounded-md bg-white/[0.03] hover:bg-white/[0.08] text-[#cbd5e1] hover:text-white border border-white/[0.08] transition-colors cursor-pointer"
                >
                  certificate_authentic.png
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/25 text-[#f87171] text-[12px]">
                {errorMsg}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] font-mono text-[#889288]">
                Network: Polygon Amoy (80002)
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="bg-[#7cff2b] hover:bg-[#93ff52] disabled:opacity-60 text-black font-semibold px-6 py-2.5 rounded-lg text-[13px] transition-colors flex items-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-black border-t-transparent animate-spin" />
                    <span>Registering...</span>
                  </>
                ) : (
                  <span>Mint Attestation Proof</span>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right: Clean Recent Feed */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {mintedResult && (
            <div className="rounded-2xl bg-[#7cff2b]/[0.06] border border-[#7cff2b]/25 p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold text-[#7cff2b]">
                  {mintedResult.status === 'ALREADY_REGISTERED'
                    ? 'Already Registered'
                    : 'Attestation Minted'}
                </span>
                <span className="font-mono text-[11px] text-[#cbd5e1]">
                  {mintedResult.processing_time_ms}ms
                </span>
              </div>
              <p className="text-[12px] text-[#cbd5e1]">{mintedResult.message}</p>
              <div className="font-mono text-[11px] text-[#889288] flex flex-col gap-1 pt-1">
                <div className="truncate text-white">SHA-256: {mintedResult.displaySha}</div>
                {mintedResult.phash && <div className="truncate">pHash: {mintedResult.phash}</div>}
                {mintedResult.txHash && (
                  <div className="truncate">
                    Tx ({mintedResult.blockNum}): {mintedResult.txHash}
                  </div>
                )}
              </div>
              {mintedResult.blockchain?.polygonscan && (
                <a
                  href={mintedResult.blockchain.polygonscan}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[12px] text-[#7cff2b] hover:underline font-mono inline-flex items-center gap-1 pt-1"
                >
                  View on PolygonScan
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </a>
              )}
            </div>
          )}

          <div className="rounded-2xl bg-white/[0.02] border border-white/[0.08] p-6 flex flex-col gap-4">
            <h4 className="text-[14px] font-semibold text-white">Recent Registry Proofs</h4>

            <div className="divide-y divide-white/[0.06]">
              {recentProofs.map((proof, i) => (
                <div key={`${proof.hash}-${i}`} className="py-3 first:pt-0 last:pb-0 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-white truncate max-w-[220px]">
                      {proof.title}
                    </span>
                    <span className="text-[11px] text-[#889288] font-mono">{proof.time}</span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#889288]">
                    <span>{proof.hash}</span>
                    <span className="text-[#7cff2b]">{proof.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
