export const SMART_CONTRACT_ADDRESS = '0x71Ca49B2834b92b678129038237b60eE2325a49B';
export const REGISTRY_CONTRACT_FULL = '0x7b85A3C59489EcBe77E38B3f0B48006C71a07018';

export const QUADRANTS = [
  { id: 'Q1', shortLabel: 'Q1 · Header', title: 'Top Header Title', coords: '[X:000, Y:000]' },
  { id: 'Q2', shortLabel: 'Q2 · Seal', title: 'Certificate Seal', coords: '[X:140, Y:320]' },
  { id: 'Q3', shortLabel: 'Q3 · Signature', title: 'Signature Registry', coords: '[X:280, Y:320]' },
  { id: 'Q4', shortLabel: 'Q4 · Metrics', title: 'Grade & Degree Metrics', coords: '[X:000, Y:640]' },
  { id: 'Q5', shortLabel: 'Q5 · Stamp', title: 'Issuer Authority Stamp', coords: '[X:140, Y:640]' },
  { id: 'Q6', shortLabel: 'Q6 · Watermark', title: 'Watermark Matrix', coords: '[X:280, Y:640]' },
];

export const PRESET_DATA = {
  original: {
    key: 'original',
    filename: 'stanford_attestation_original.pdf',
    hash: '0x8f2ae0bb39c894d0e91c77840134bd910248a31e8470123be800a7b489dca301',
    storedHash: '0x8f2ae0bb39c894d0e91c77840134bd910248a31e8470123be800a7b489dca301',
    block: '#12,849,201',
    blockStatus: 'Confirmed (12 blocks ago)',
    tx: '0x4e8a93bc712f5678cd92b0123ef456789abcde0123456789abcdef0123456789',
    step1: {
      badgeText: 'EXACT MATCH',
      badgeTone: 'emerald',
      iconTone: 'cyan',
      icon: 'check_circle',
      desc: 'Cryptographic seal is unbroken. Registered by official authority on Polygon Amoy.',
      matchPercent: '100% Bitwise Match',
    },
    ai: {
      confidence: '99.8%',
      confidenceTone: 'white',
      confidenceSub: 'High integrity proof',
      verdictTone: 'emerald',
      ela: '0.03',
      elaDesc: 'Uniform compression gradient',
      gan: '0.01%',
      ganDesc: 'No diffusion noise artifacts',
      heatmapText: '0 Tampered Quadrants',
      heatmapTone: 'emerald',
      summary:
        'Metadata Exif matches cryptographic timestamp. Camera model: Hasselblad H6D-100c RAW master.',
      resolution: '2048 x 1536 px • 6 ROI',
      quadrants: [
        { pass: true, ela: '0.01%', neural: '0.02%', fft: '99.9% Authentic', sigma: '0.012 σ', note: 'Canonical' },
        { pass: true, ela: '0.02%', neural: '0.01%', fft: '99.8% Authentic', sigma: '0.018 σ', note: 'Baseline Valid' },
        { pass: true, ela: '0.03%', neural: '0.02%', fft: '99.7% Authentic', sigma: '0.022 σ', note: 'Authentic' },
        { pass: true, ela: '0.02%', neural: '0.01%', fft: '99.8% Authentic', sigma: '0.019 σ', note: 'Uniform Matrix' },
        { pass: true, ela: '0.02%', neural: '0.01%', fft: '99.9% Authentic', sigma: '0.015 σ', note: 'Canonical' },
        { pass: true, ela: '0.01%', neural: '0.00%', fft: '100% Authentic', sigma: '0.010 σ', note: 'Pure Background' },
      ],
    },
  },
  mutated: {
    key: 'mutated',
    filename: 'stanford_attestation_altered_gpa.pdf',
    hash: '0xd7a3901bce4710928e0018f921ab07e841289cba00123456789abcdef0123456',
    storedHash: '0x8f2ae0bb39c894d0e91c77840134bd910248a31e8470123be800a7b489dca301',
    block: '#12,849,201 (Discrepancy)',
    blockStatus: 'Discrepancy in Seal Block',
    tx: '0x4e8a93bc712f5678cd92b0123ef456789abcde0123456789abcdef0123456789',
    step1: {
      badgeText: 'MUTATED',
      badgeTone: 'red',
      iconTone: 'red',
      icon: 'warning',
      desc: 'Digital signature mismatch: 14% byte delta or subtle pixel manipulation identified in credential seal.',
      matchPercent: 'Mismatch Detected',
    },
    ai: {
      confidence: '18.4%',
      confidenceTone: 'red',
      confidenceSub: 'Tamper warning: Synthetic anomaly',
      verdictTone: 'red',
      ela: '4.82',
      elaDesc: 'Localized resaving anomaly (Q3/Q4)',
      gan: '87.4%',
      ganDesc: 'GAN diffusion residual in seal',
      heatmapText: '2 Tampered Quadrants (Q3, Q4)',
      heatmapTone: 'red',
      summary:
        'Warning: Font kerning & pixel density deviate around honors grade stamp. ELA highlights clone tool artifacts.',
      resolution: '2048 x 1536 px • 6 ROI',
      quadrants: [
        { pass: true, ela: '0.02%', neural: '0.03%', fft: '99.7% Authentic', sigma: '0.014 σ', note: 'Baseline Valid' },
        { pass: true, ela: '0.03%', neural: '0.04%', fft: '99.5% Authentic', sigma: '0.021 σ', note: 'Baseline Valid' },
        { pass: false, ela: '14.8%', neural: '89.2%', fft: '14.1% Anomaly', sigma: '4.910 σ', note: 'Clone Artifact' },
        { pass: false, ela: '11.2%', neural: '84.6%', fft: '19.4% Anomaly', sigma: '4.120 σ', note: 'Resaved Patch' },
        { pass: true, ela: '0.03%', neural: '0.02%', fft: '99.6% Authentic', sigma: '0.017 σ', note: 'Canonical' },
        { pass: true, ela: '0.02%', neural: '0.01%', fft: '99.8% Authentic', sigma: '0.012 σ', note: 'Pure Background' },
      ],
    },
  },
  unregistered: {
    key: 'unregistered',
    filename: 'unsigned_executive_headshot.png',
    hash: '0x0182bf90a84129bcdef009182374618290384716253491823746192837461524',
    storedHash: '0x0000000000000000000000000000000000000000',
    block: 'N/A (No Record)',
    blockStatus: 'Ledger Ingestion Missing',
    tx: null,
    step1: {
      badgeText: 'UNREGISTERED',
      badgeTone: 'neutral',
      iconTone: 'neutral',
      icon: 'help_outline',
      desc: 'No cryptographic attestation record exists on the Polygon Amoy PoS ledger.',
      matchPercent: '0% Match',
    },
    ai: {
      confidence: '54.2%',
      confidenceTone: 'white',
      confidenceSub: 'Unsigned neutral capture',
      verdictTone: 'emerald',
      ela: '0.12',
      elaDesc: 'Standard JPEG compression',
      gan: '4.3%',
      ganDesc: 'No generative synthesis found',
      heatmapText: 'Unverified Origin',
      heatmapTone: 'emerald',
      summary:
        'Asset possesses valid file structure but lacks an authoritative cryptographic seal or issuer signature.',
      resolution: '1920 x 1080 px • 6 ROI',
      quadrants: [
        { pass: true, ela: '0.05%', neural: '3.9%', fft: '94.2% Natural', sigma: '0.095 σ', note: 'Unsigned' },
        { pass: true, ela: '0.04%', neural: '4.1%', fft: '93.8% Natural', sigma: '0.088 σ', note: 'Unsigned' },
        { pass: true, ela: '0.06%', neural: '4.6%', fft: '93.1% Natural', sigma: '0.112 σ', note: 'Unsigned' },
        { pass: true, ela: '0.05%', neural: '4.2%', fft: '94.0% Natural', sigma: '0.099 σ', note: 'Unsigned' },
        { pass: true, ela: '0.05%', neural: '4.0%', fft: '94.5% Natural', sigma: '0.091 σ', note: 'Unsigned' },
        { pass: true, ela: '0.04%', neural: '3.8%', fft: '95.1% Natural', sigma: '0.082 σ', note: 'Unsigned' },
      ],
    },
  },
};

export const INITIAL_RECENT_PROOFS = [
  {
    title: 'ISO-27001 Security Audit',
    time: '2 mins ago',
    hash: '0x51c9...890a',
    status: 'Confirmed',
  },
  {
    title: 'Executive Board Resolution 2025',
    time: '14 mins ago',
    hash: '0x18ab...774f',
    status: 'Confirmed',
  },
  {
    title: 'Patent Assignment Ledger #491',
    time: '1 hour ago',
    hash: '0x77bc...112d',
    status: 'Confirmed',
  },
];

export async function computeSha256Hex(arrayBuffer) {
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return '0x' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
