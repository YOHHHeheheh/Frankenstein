import { useEffect, useRef, useState } from 'react';
import { PRESET_DATA, SMART_CONTRACT_ADDRESS } from '../data/presets';

const OS_PROFILES = {
  mac: {
    id: 'mac',
    label: 'macOS',
    shell: 'zsh',
    prompt: 'veriproof@macbook ~/sdk %',
    title: '~/veriproof-sdk — zsh',
    quickCommands: [
      { label: 'Hash File', cmd: 'shasum -a 256 stanford_attestation_original.pdf' },
      { label: 'Verify On-Chain', cmd: `veriproof verify ${PRESET_DATA.original.hash.slice(0, 18)}...` },
      { label: 'Network Status', cmd: 'veriproof status --chain 80002' },
    ],
  },
  windows: {
    id: 'windows',
    label: 'Windows',
    shell: 'PowerShell',
    prompt: 'PS C:\\Users\\veriproof\\sdk>',
    title: 'Windows PowerShell — VeriProof CLI',
    quickCommands: [
      { label: 'Hash File', cmd: 'Get-FileHash .\\stanford_attestation_original.pdf -Algorithm SHA256' },
      { label: 'Verify On-Chain', cmd: `veriproof.exe verify ${PRESET_DATA.original.hash.slice(0, 18)}...` },
      { label: 'Network Status', cmd: 'veriproof.exe status --chain 80002' },
    ],
  },
  linux: {
    id: 'linux',
    label: 'Linux',
    shell: 'bash',
    prompt: 'ubuntu@amoy-node:~/veriproof$',
    title: 'ubuntu@amoy-node: ~/veriproof (bash)',
    quickCommands: [
      { label: 'Hash File', cmd: 'sha256sum stanford_attestation_original.pdf' },
      { label: 'Verify On-Chain', cmd: `veriproof verify ${PRESET_DATA.original.hash.slice(0, 18)}...` },
      { label: 'Network Status', cmd: 'veriproof status --chain 80002' },
    ],
  },
};

export default function SdkDrawer({ isOpen, onClose }) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const logEndRef = useRef(null);

  const [osTab, setOsTab] = useState('mac');
  const [commandInput, setCommandInput] = useState('');
  const [history, setHistory] = useState([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [lines, setLines] = useState([
    {
      type: 'info',
      text: 'VeriProof Interactive Terminal v2.4 (Polygon Amoy ChainID: 80002)',
    },
    {
      type: 'muted',
      text: 'Type "help" for available commands, or click a quick command above.',
    },
  ]);

  const profile = OS_PROFILES[osTab];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      setTimeout(() => inputRef.current?.focus(), 50);
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  // Fallback light-dismiss for browsers without native closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e) => {
      pressedOutside = outside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && outside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const executeCommand = (rawCmd) => {
    const trimmed = rawCmd.trim();
    if (!trimmed) return;

    setHistory((prev) => [trimmed, ...prev]);
    setHistoryIdx(-1);

    const lower = trimmed.toLowerCase();
    const nextLines = [{ type: 'prompt', prompt: profile.prompt, text: trimmed }];

    if (lower === 'clear' || lower === 'cls') {
      setLines([]);
      setCommandInput('');
      return;
    }

    if (lower === 'help') {
      nextLines.push(
        { type: 'accent', text: 'Available VeriProof Terminal Commands:' },
        { type: 'muted', text: '  help                 Show this command reference' },
        { type: 'muted', text: '  status               Query Polygon Amoy RPC & smart contract' },
        { type: 'muted', text: '  verify <hash>        Check SHA-256 attestation on-chain' },
        { type: 'muted', text: '  shasum / sha256sum   Compute example SHA-256 digest' },
        { type: 'muted', text: '  sdk                  Print TypeScript SDK snippet' },
        { type: 'muted', text: '  clear / cls          Clear terminal output' }
      );
    } else if (lower.includes('status')) {
      nextLines.push(
        { type: 'success', text: '● Polygon Amoy PoS Connected (Chain ID: 80002)' },
        { type: 'muted', text: `  Contract : ${SMART_CONTRACT_ADDRESS}` },
        { type: 'muted', text: '  Block    : #12,849,201 • Epoch #492,108' },
        { type: 'muted', text: '  Model    : ViT-Forensics-L/14 (Ready)' }
      );
    } else if (
      lower.includes('shasum') ||
      lower.includes('sha256sum') ||
      lower.includes('get-filehash')
    ) {
      nextLines.push(
        { type: 'accent', text: `${PRESET_DATA.original.hash.slice(2)}  stanford_attestation_original.pdf` },
        { type: 'muted', text: `OS Shell: ${profile.label} (${profile.shell})` }
      );
    } else if (lower.startsWith('verify') || lower.includes('veriproof')) {
      const isMutated = lower.includes('d7a390');
      if (isMutated) {
        nextLines.push(
          { type: 'error', text: '✖ MUTATED — Digital signature mismatch detected (18.4% confidence)' }
        );
      } else {
        nextLines.push(
          { type: 'success', text: '✔ EXACT MATCH — 100% Bitwise Match on Polygon Amoy (#12,849,201)' },
          { type: 'muted', text: '  Authenticity: 99.8% • ELA Variance: 0.03 σ • GAN: 0.01%' }
        );
      }
    } else if (lower === 'sdk') {
      nextLines.push(
        { type: 'accent', text: 'import { ethers } from "ethers";' },
        { type: 'muted', text: 'const contract = new ethers.Contract(REGISTRY_ADDRESS, ABI, amoyProvider);' },
        { type: 'muted', text: 'const proof = await contract.getAttestation(hash);' }
      );
    } else if (lower === 'whoami') {
      nextLines.push({ type: 'muted', text: `${profile.label} • ${profile.shell} • VeriProof Operator` });
    } else {
      nextLines.push({
        type: 'error',
        text: `${profile.shell}: command recognized as custom input "${trimmed}". Type "help" for built-in CLI commands.`,
      });
    }

    setLines((prev) => [...prev, ...nextLines]);
    setCommandInput('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length > 0 && historyIdx < history.length - 1) {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setCommandInput(history[nextIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx > 0) {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setCommandInput(history[nextIdx]);
      } else {
        setHistoryIdx(-1);
        setCommandInput('');
      }
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="sdk-terminal-title"
      closedby="any"
      onClose={onClose}
      className="m-auto w-[min(94vw,960px)] max-h-[90vh] bg-transparent p-0 border-0 outline-none overflow-visible text-[#f5f5f7]"
    >
      <div className="terminal-font bg-[#050507]/85 backdrop-blur-2xl text-[#f5f5f7] rounded-[24px] overflow-hidden shadow-[0_24px_80px_-12px_rgba(0,0,0,0.9)] border border-white/15 border-t-white/25 flex flex-col">
        {/* Top Title Bar */}
        <div className="px-5 py-3.5 bg-black/80 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Terminal"
                title="Close Terminal"
                className="w-3 h-3 rounded-full bg-[#ef4444] shadow-[0_0_6px_rgba(239,68,68,0.5)] hover:brightness-125 transition-all cursor-pointer"
              />
              <span className="w-3 h-3 rounded-full bg-[#f59e0b] shadow-[0_0_6px_rgba(245,158,11,0.5)]" />
              <span className="w-3 h-3 rounded-full bg-[#10b981] shadow-[0_0_6px_rgba(16,185,129,0.5)]" />
            </div>
            <h1
              id="sdk-terminal-title"
              className="text-[12px] font-mono text-[#94a3b8] ml-2 truncate"
            >
              {profile.title}
            </h1>
          </div>

          {/* OS Section Switcher: macOS, Windows, Linux */}
          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Operating System Shell"
              className="flex items-center p-0.5 bg-white/[0.06] border border-white/10 rounded-full text-[11px] font-mono"
            >
              {Object.values(OS_PROFILES).map((os) => (
                <button
                  key={os.id}
                  type="button"
                  role="tab"
                  aria-selected={osTab === os.id}
                  onClick={() => setOsTab(os.id)}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                    osTab === os.id
                      ? 'bg-[#00f0ff]/20 text-[#00f0ff] border border-[#00f0ff]/40'
                      : 'text-[#94a3b8] hover:text-white border border-transparent'
                  }`}
                >
                  {os.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Terminal Modal"
              className="p-1 rounded-md text-[#94a3b8] hover:text-white hover:bg-white/10 transition-colors flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </div>

        {/* OS Quick Commands Bar */}
        <div className="px-5 py-2.5 bg-white/[0.02] border-b border-white/[0.08] flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="text-[#94a3b8] mr-1">{profile.label} ({profile.shell}):</span>
          {profile.quickCommands.map((qc) => (
            <button
              key={qc.label}
              type="button"
              onClick={() => executeCommand(qc.cmd)}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-[#00f0ff]/15 text-[#cbd5e1] hover:text-[#00f0ff] border border-white/10 hover:border-[#00f0ff]/40 transition-colors cursor-pointer"
            >
              {qc.label}
            </button>
          ))}
        </div>

        {/* Interactive Terminal Output & Prompt */}
        <div
          onClick={() => inputRef.current?.focus()}
          className="p-5 font-mono text-[12px] leading-relaxed overflow-y-auto h-[380px] bg-[#020203] flex flex-col gap-1.5 cursor-text"
        >
          {lines.map((line, i) => {
            if (line.type === 'prompt') {
              return (
                <div key={i} className="flex flex-wrap gap-2">
                  <span className="text-[#10b981] shrink-0">{line.prompt}</span>
                  <span className="text-white">{line.text}</span>
                </div>
              );
            }
            const colorClass =
              line.type === 'success'
                ? 'text-[#34d399]'
                : line.type === 'error'
                  ? 'text-[#f87171]'
                  : line.type === 'accent'
                    ? 'text-[#00f0ff]'
                    : line.type === 'info'
                      ? 'text-white font-semibold'
                      : 'text-[#94a3b8]';
            return (
              <div key={i} className={`${colorClass} whitespace-pre-wrap break-all`}>
                {line.text}
              </div>
            );
          })}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeCommand(commandInput);
            }}
            className="flex items-center gap-2 pt-1"
          >
            <span className="text-[#10b981] shrink-0">{profile.prompt}</span>
            <input
              ref={inputRef}
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Enter command (e.g. help, status, verify, clear)..."
              aria-label="Terminal command input"
              className="flex-1 bg-transparent text-white placeholder-white/25 outline-none font-mono text-[12px]"
            />
          </form>
          <div ref={logEndRef} />
        </div>
      </div>
    </dialog>
  );
}
