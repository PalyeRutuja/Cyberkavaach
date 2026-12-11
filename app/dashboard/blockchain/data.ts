// Shared dummy data for CyberKavach Blockchain Explorer

export type ThreatType = 'deepfake' | 'phishing' | 'prompt_injection' | 'honeypot';

export interface ThreatTx {
  id: number;
  type: ThreatType;
  source: string;
  confidence: number;
  leafHash: string;
  status: 'sealed' | 'unbatched';
  blockId: number;
}

const THREAT_TYPES: ThreatType[] = ['deepfake', 'phishing', 'prompt_injection', 'honeypot'];

const PHISHING_SOURCES = [
  'https://secure-login.bank-verify.xyz/auth',
  'https://paypal.support-login.net/confirm',
  'https://microsoft-account.verify-now.com/reset',
  'https://amazon.login-secure.info/signin',
  'https://google.com.auth-verify.ru/oauth',
  'https://netflix.billing-update.xyz/payment',
  'https://apple-id.verify-account.pw/unlock',
  'https://coinbase.secure-verify.net/wallet',
  'https://steam.login-confirm.io/trade',
  'https://crypto-wallet.support-team.xyz/recover',
];

const DEEPFAKE_SOURCES = [
  '/media/uploads/2024/11/face_swap_720p.mp4',
  '/tmp/deepfake_render/output_v3.mp4',
  '/var/media/synthetic_audio_clip.wav',
  '/home/user/Desktop/fake_id_document.jpg',
  '/uploads/video/ai_generated_face_001.mp4',
  '/media/processed/voice_clone_sample.mp3',
  '/tmp/gan_output/realistic_portrait.png',
  '/data/synthetic/face_morph_final.mp4',
  '/var/tmp/deepfake_v2_hires.mov',
  '/home/user/Documents/ai_video_final.mp4',
];

const HONEYPOT_SOURCES = [
  '192.168.1.45',
  '10.0.0.237',
  '172.16.254.1',
  '203.0.113.42',
  '198.51.100.67',
  '10.10.10.15',
  '192.168.100.200',
  '172.31.0.45',
  '203.0.113.89',
  '198.51.100.12',
];

const INJECTION_SOURCES = [
  '/chat/session/gpt4-thread-0x44f2a',
  '/api/llm/chat/completions/session-882',
  '/chat/user-session/claude-thread-7f3b',
  '/llm/prompt/injection-attempt-0x9c3d',
  '/chat/api/v2/session-gemini-0x5e12',
  '/llm/thread/suspicious-prompt-0xa4c9',
  '/chat/completion/user-0x3312/inject',
  '/api/chat/gpt35-session-overflow-01',
  '/llm/session/prompt-escape-0xb87d',
  '/chat/user/jailbreak-attempt-session-3',
];

// Simple deterministic hash (not cryptographic, just for display)
function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  // Make it look like a sha256 (64 hex chars)
  const h = Math.abs(hash).toString(16).padStart(8, '0');
  const segments = [
    h,
    (Math.abs(hash * 7 + 31337) & 0xffffffff).toString(16).padStart(8, '0'),
    (Math.abs(hash * 13 + 99991) & 0xffffffff).toString(16).padStart(8, '0'),
    (Math.abs(hash * 17 + 65537) & 0xffffffff).toString(16).padStart(8, '0'),
    (Math.abs(hash * 19 + 12345) & 0xffffffff).toString(16).padStart(8, '0'),
    (Math.abs(hash * 23 + 54321) & 0xffffffff).toString(16).padStart(8, '0'),
    (Math.abs(hash * 29 + 11111) & 0xffffffff).toString(16).padStart(8, '0'),
    (Math.abs(hash * 31 + 77777) & 0xffffffff).toString(16).padStart(8, '0'),
  ];
  return '0x' + segments.join('');
}

const CONFIDENCE_VALUES = [
  0.97, 0.89, 0.95, 0.82, 0.99, 0.76, 0.88, 0.93, 0.78, 0.91,
  0.85, 0.96, 0.80, 0.87, 0.94, 0.75, 0.92, 0.83, 0.98, 0.86,
];

function getSource(type: ThreatType, idx: number): string {
  switch (type) {
    case 'phishing': return PHISHING_SOURCES[idx % PHISHING_SOURCES.length];
    case 'deepfake': return DEEPFAKE_SOURCES[idx % DEEPFAKE_SOURCES.length];
    case 'honeypot': return HONEYPOT_SOURCES[idx % HONEYPOT_SOURCES.length];
    case 'prompt_injection': return INJECTION_SOURCES[idx % INJECTION_SOURCES.length];
  }
}

export const THREATS: ThreatTx[] = Array.from({ length: 200 }, (_, i) => {
  const id = i + 1;
  const type = THREAT_TYPES[i % THREAT_TYPES.length];
  const source = getSource(type, Math.floor(i / THREAT_TYPES.length));
  const confidence = CONFIDENCE_VALUES[i % CONFIDENCE_VALUES.length];
  const leafHash = simpleHash(`threat-${id}-${type}-${source}-${confidence}`);
  const status: 'sealed' | 'unbatched' = id <= 12 ? 'sealed' : 'unbatched';
  const blockId = Math.ceil(id / 50);
  return { id, type, source, confidence, leafHash, status, blockId };
});

// Block merkle roots (deterministic from block data)
export const BLOCK_MERKLE_ROOTS: Record<number, string> = {
  1: '0x' + 'a3f8c2e1d9b7456f8a2c4e6b0d3f5a7e9b1c4e6f8a0b2d4e6f8a0b2d4e6f8a0',
  2: '0x' + 'b4e9d3f2c0a8567e9b3d5f7a1c4e6b8d0f2a4c6e8b0d2f4a6c8e0b2d4f6a8c0',
  3: '0x' + 'c5f0e4a3d1b9678f0c4e6a8b2d5f7a9c1e3a5c7e9b1d3f5a7c9e1b3d5f7a9c1',
  4: '0x' + 'd6a1f5b4e2c0789a1d5f7b9c3e6a8b0d2f4a6c8e0b2d4f6a8c0e2b4d6f8a0b2',
};

export const BLOCK_TIMESTAMPS: Record<number, string> = {
  1: '2024-11-15T08:23:14Z',
  2: '2024-11-15T09:47:32Z',
  3: '2024-11-15T11:12:05Z',
  4: '2024-11-15T12:38:49Z',
};

// Real on-chain batches
export const ONCHAIN_BATCHES = [
  {
    id: 0,
    txHash: '0xc4eff0eee709eaeaf4d0bbddcd24c9b0617ecd92c23406a7254bd24674932794',
    block: 2431490,
    txCount: 8,
    merkleRoot: '0x7b82edd6a3f8c2e1d9b7456f8a2c4e6b0d3f5a7e9b1c4e6f8a0b2d4e6f8a0b2',
    status: 'onchain' as const,
    timestamp: '2024-11-15T08:23:14Z',
  },
  {
    id: 1,
    txHash: '0xe81fa91f9b920d21a9866cd0bbdddba8459a49752b902b1e61890a0ca3e93651',
    block: 2431491,
    txCount: 4,
    merkleRoot: '0x939ba47bb4e9d3f2c0a8567e9b3d5f7a1c4e6b8d0f2a4c6e8b0d2f4a6c8e0b2',
    status: 'onchain' as const,
    timestamp: '2024-11-15T09:47:32Z',
  },
];

export const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_MERKLE_CONTRACT_ADDRESS || process.env.CONTRACT_ADDRESS || '0x0000000000000000000000000000000000000000';
export const HOODI_EXPLORER = 'https://hoodi.etherscan.io';
export const HOODI_RPC = 'https://ethereum-hoodi-rpc.publicnode.com';
