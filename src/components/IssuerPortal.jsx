import { useState, useRef } from 'react';
import { INITIAL_RECENT_PROOFS, computeSha256Hex } from '../data/presets';

export default function IssuerPortal({ onProofMinted }) {
  const [title, setTitle] = useState('Stanford Medical Doctorate - Class of 2025 Attestation');
  const [org, setOrg] = useState('Stanford Registrar (did:ethr:amoy:0x71...)');
  const [signer, setSigner] = useState('0xA918c...02E1');
  const [selectedFile, setSelectedFile] = useState({
    name: 'doctorate_diploma_master.pdf',
    sizeLabel: '3.1 MB',
    hash: '0x3d901a4c8e20f91827364510928374651029384756102938475610293849bca4',
  });
  const [recentProofs, setRecentProofs] = useState(INITIAL_RECENT_PROOFS);
  const [submitting, setSubmitting] = useState(false);
  const [mintedTx, setMintedTx] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileChange = async (file) => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const hash = await computeSha256Hex(buffer);
    setSelectedFile({
      name: file.name,
      sizeLabel: `${(file.size / 1024).toFixed(1)} KB`,
      hash,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitting(true);
    setTimeout(() => {
      const txHash =
        '0x9b32c10a4e8d89a77610fa094892c901e82bb302' +
        Math.random().toString(16).slice(2, 26).padEnd(24, '0');
      const shortHash = `${selectedFile.hash.slice(0, 6)}...${selectedFile.hash.slice(-4)}`;

      setRecentProofs((prev) => [
        { title, time: 'Just now', hash: shortHash, status: 'Confirmed' },
        ...prev.slice(0, 4),
      ]);

      onProofMinted?.({
        title,
        org,
        hash: selectedFile.hash,
        tx: txHash,
        block: '#12,849,202',
      });

      setSubmitting(false);
      setMintedTx(txHash);
    }, 900);
  };

  return (
    <div className="snap-block max-w-[1040px] mx-auto px-4 sm:px-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Form to Register Attestation */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div className="dark-glass-panel shimmer-border relative rounded-[24px] p-6 sm:p-7 flex flex-col gap-5 scroll-reveal reveal-on-scroll">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30 uppercase tracking-wider">
                Authority Attestor
              </span>
              <h3 className="text-2xl font-semibold tracking-tight text-white mt-2">
                Register New Proof on Polygon Amoy
              </h3>
              <p className="text-[13px] text-[#94a3b8] mt-1 leading-normal">
                Commit canonical digital asset hashes to the VeriProof immutable ledger. Creates an
                ERC-721 tamper-proof attestation.
              </p>
            </div>

            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-medium text-white" htmlFor="issuer-title">
                  Credential or Asset Title
                </label>
                <input
                  id="issuer-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[12px] bg-black/50 border border-white/10 text-white placeholder-white/40 text-[13px] outline-none focus:border-[#00f0ff] focus:shadow-[0_0_12px_rgba(0,240,255,0.25)] transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-medium text-white" htmlFor="issuer-org">
                    Issuing Organization (DID)
                  </label>
                  <input
                    id="issuer-org"
                    type="text"
                    required
                    value={org}
                    onChange={(e) => setOrg(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-[12px] bg-black/50 border border-white/10 text-white placeholder-white/40 text-[13px] outline-none focus:border-[#00f0ff] focus:shadow-[0_0_12px_rgba(0,240,255,0.25)] transition-all"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-medium text-white" htmlFor="issuer-signer">
                    Signer Public Key
                  </label>
                  <input
                    id="issuer-signer"
                    type="text"
                    required
                    value={signer}
                    onChange={(e) => setSigner(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-[12px] bg-black/50 border border-white/10 text-white placeholder-white/40 text-[13px] outline-none focus:border-[#00f0ff] focus:shadow-[0_0_12px_rgba(0,240,255,0.25)] transition-all"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-white">
                  File Ingestion &amp; Hash Calculation
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-3.5 rounded-[14px] bg-black/40 hover:bg-black/60 border border-white/10 hover:border-[#00f0ff]/40 flex items-center justify-between transition-colors cursor-pointer text-left"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    aria-label="Select file to hash and mint"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                  />
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="material-symbols-outlined text-[22px] text-[#00f0ff] shrink-0">
                      cloud_upload
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[13px] font-semibold text-white truncate">
                        {selectedFile.name}
                      </span>
                      <span className="text-[11px] text-[#94a3b8] font-mono truncate">
                        Calculated Hash: {selectedFile.hash.slice(0, 10)}...
                        {selectedFile.hash.slice(-5)} ({selectedFile.sizeLabel})
                      </span>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-mono text-[#00f0ff] border border-white/10 shrink-0">
                    Auto-Hashed
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div className="p-3 rounded-[12px] bg-black/40 border border-white/10">
                  <span className="text-[10px] text-[#94a3b8] uppercase font-semibold block">
                    Expiry Epoch
                  </span>
                  <span className="text-[12px] font-medium font-mono text-white">
                    Perpetual (0x0)
                  </span>
                </div>
                <div className="p-3 rounded-[12px] bg-black/40 border border-white/10">
                  <span className="text-[10px] text-[#94a3b8] uppercase font-semibold block">
                    Revocation Delegate
                  </span>
                  <span className="text-[12px] font-medium font-mono text-white">
                    Enabled (Multi-sig)
                  </span>
                </div>
                <div className="p-3 rounded-[12px] bg-black/40 border border-white/10">
                  <span className="text-[10px] text-[#94a3b8] uppercase font-semibold block">
                    Target Network
                  </span>
                  <span className="text-[12px] font-medium font-mono text-[#00f0ff]">
                    Polygon Amoy PoS
                  </span>
                </div>
              </div>

              <div className="pt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[#94a3b8]">
                  <span className="material-symbols-outlined text-[15px] text-[#00f0ff]">
                    gas_meter
                  </span>
                  <span>Estimated Gas: ~0.0021 AMOY MATIC</span>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-gradient-to-r from-[#00f0ff] to-[#0284c7] hover:from-[#38bdf8] hover:to-[#0369a1] disabled:opacity-70 text-black font-semibold px-6 py-2.5 rounded-full text-[13px] transition-all shadow-lg neon-glow-cyan flex items-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-black border-t-transparent animate-spin" />
                      <span>Broadcasting to Amoy...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[16px]">lock</span>
                      <span>Mint Attestation Proof</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Recent Ledger Proofs & Live Gas */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {mintedTx && (
            <div className="p-5 rounded-[20px] bg-[#10b981]/15 border border-[#10b981]/40 shadow-xl flex flex-col gap-2">
              <div className="flex items-center gap-2 text-[#34d399] font-semibold text-[15px]">
                <span className="material-symbols-outlined text-[20px]">task_alt</span>
                <span>Attestation Successfully Minted!</span>
              </div>
              <p className="text-[12px] text-[#cbd5e1]">
                Tx included on Block #12,849,202. Polygon Amoy registry synchronized.
              </p>
              <div className="font-mono text-[10px] text-white bg-black/50 p-2.5 rounded-[10px] truncate border border-white/10">
                Tx: {mintedTx}
              </div>
            </div>
          )}

          <div className="dark-glass-panel shimmer-border relative rounded-[24px] p-6 flex flex-col gap-4 scroll-reveal reveal-on-scroll stagger-1">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[#94a3b8] uppercase tracking-wider block">
                  Registry Feed
                </span>
                <h4 className="text-[18px] font-semibold text-white">Recent Organization Proofs</h4>
              </div>
              <span className="w-2 h-2 rounded-full bg-[#00f0ff] shadow-[0_0_8px_#00f0ff] animate-pulse" />
            </div>

            <div className="flex flex-col gap-2.5">
              {recentProofs.map((proof, i) => (
                <div
                  key={`${proof.hash}-${i}`}
                  className="p-3.5 rounded-[14px] bg-black/40 border border-white/10 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-white truncate max-w-[200px]">
                      {proof.title}
                    </span>
                    <span className="text-[11px] text-[#94a3b8] font-mono">{proof.time}</span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#94a3b8]">
                    <span>Hash: {proof.hash}</span>
                    <span className="text-[#10b981] font-medium">{proof.status}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-col gap-1.5 text-[11px] text-[#94a3b8]">
              <div className="flex justify-between">
                <span>Polygon Amoy RPC:</span>
                <span className="font-mono text-white">rpc-amoy.polygon.technology</span>
              </div>
              <div className="flex justify-between">
                <span>Registry Contract:</span>
                <span className="font-mono text-[#00f0ff]">0x7b85A3...7018</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
