// Reads an OpenTimestamps proof (.ots): a chain of small operations that turns
// a file's SHA-256 into the Merkle root of a Bitcoin block. If the chain ends
// at the root of block N, the file existed when block N was mined.
const MAGIC = '004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294';
const BITCOIN = '0588960d73d71901';
const PENDING = '83dfe30d2ef90c8e';

export const toHex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map((v) => parseInt(v, 16)));
export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource));
const join = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

export interface Attestation {
  kind: 'bitcoin' | 'pending' | 'unknown';
  height?: number;
  calendar?: string;
  message: Uint8Array; // what the chain of operations arrived at
  path: Uint8Array; // the operations' own bytes, from the file hash to here
}

export async function readProof(proof: Uint8Array): Promise<{ digest: Uint8Array; attestations: Attestation[] }> {
  let at = 0;
  const take = (n: number) => {
    if (at + n > proof.length) throw new Error('The proof ends early');
    return proof.slice(at, (at += n));
  };
  const varint = () => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const [b] = take(1);
      value += (b & 0x7f) * 2 ** shift;
      if (!(b & 0x80)) return value;
    }
  };
  if (toHex(take(31)) !== MAGIC || take(1)[0] !== 1 || take(1)[0] !== 8) throw new Error('Not a SHA-256 OpenTimestamps proof');
  const digest = take(32);
  const attestations: Attestation[] = [];

  async function walk(message: Uint8Array, path: Uint8Array): Promise<void> {
    for (;;) {
      const [tag] = take(1);
      if (tag !== 0xff) return step(tag, message, path);
      await step(take(1)[0], message, path);
    }
  }
  async function step(tag: number, message: Uint8Array, path: Uint8Array): Promise<void> {
    const began = at - 1;
    if (tag === 0x00) {
      const kind = toHex(take(8));
      const payload = take(varint());
      if (kind === BITCOIN) {
        let height = 0;
        for (const [i, b] of payload.entries()) height += (b & 0x7f) * 2 ** (7 * i);
        attestations.push({ kind: 'bitcoin', height, message, path });
      } else if (kind === PENDING) attestations.push({ kind: 'pending', calendar: new TextDecoder().decode(payload.slice(1)), message, path });
      else attestations.push({ kind: 'unknown', message, path });
      return;
    }
    let result: Uint8Array;
    if (tag === 0xf0) result = join(message, take(varint()));
    else if (tag === 0xf1) result = join(take(varint()), message);
    else if (tag === 0x08) result = await sha256(message);
    else throw new Error(`The proof uses an operation this reader does not know: ${tag.toString(16)}`);
    return walk(result, join(path, proof.slice(began, at)));
  }
  await walk(digest, new Uint8Array());
  return { digest, attestations };
}

export const proofHeader = (digest: Uint8Array) => join(fromHex(`${MAGIC}0108`), digest);

export interface SealCheck {
  sha256: string;
  matches: boolean; // the file is the one that was sealed
  state: 'confirmed' | 'waiting' | 'wrong';
  height?: number;
  minedAt?: string;
}

// Hash the file, replay the proof and compare its end with the block itself.
export async function checkSeal(file: Uint8Array, proof: Uint8Array, get: (url: string) => Promise<Response> = fetch): Promise<SealCheck> {
  const digest = toHex(await sha256(file));
  const read = await readProof(proof);
  if (toHex(read.digest) !== digest) return { sha256: digest, matches: false, state: 'wrong' };
  const bitcoin = read.attestations.find((a) => a.kind === 'bitcoin');
  if (!bitcoin) return { sha256: digest, matches: true, state: 'waiting' };
  const hash = await (await get(`https://mempool.space/api/block-height/${bitcoin.height}`)).text();
  const block = (await (await get(`https://mempool.space/api/block/${hash}`)).json()) as { merkle_root: string; timestamp: number };
  const root = toHex(bitcoin.message.slice().reverse());
  return { sha256: digest, matches: true, state: root === block.merkle_root ? 'confirmed' : 'wrong', height: bitcoin.height, minedAt: new Date(block.timestamp * 1000).toISOString() };
}
