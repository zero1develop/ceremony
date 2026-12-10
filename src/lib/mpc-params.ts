import { createHash } from "node:crypto";

import { buildBls12381, buildBn128 } from "ffjavascript";

export interface ContributionDigest {
  type: number;
  hash(): string;
}

export interface MpcParams {
  csHash: string;
  contributions: ContributionDigest[];
}

export interface ParseMpcParamsOptions {
  maxContributions: number;
}

interface CurveGroup {
  F: { n8: number };
  fromRprLEM(bytes: Uint8Array, offset: number): unknown;
  toRprUncompressed(bytes: Uint8Array, offset: number, point: unknown): void;
}

interface Curve {
  G1: CurveGroup;
  G2: CurveGroup;
}

interface Section {
  start: number;
  size: number;
}

class ByteReader {
  private readonly view: DataView;
  pos = 0;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  private require(length: number): void {
    if (!Number.isInteger(length) || length < 0 || this.pos + length > this.bytes.length) {
      throw new Error("mpcParams: read past end of zkey");
    }
  }

  readBytes(length: number): Uint8Array {
    this.require(length);
    const result = this.bytes.subarray(this.pos, this.pos + length);
    this.pos += length;
    return result;
  }

  readU32(): number {
    this.require(4);
    const result = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return result;
  }

  readU64(): number {
    this.require(8);
    const low = this.view.getUint32(this.pos, true);
    const high = this.view.getUint32(this.pos + 4, true);
    this.pos += 8;
    const result = high * 2 ** 32 + low;
    if (!Number.isSafeInteger(result)) {
      throw new Error("mpcParams: section size is too large");
    }
    return result;
  }

  seek(position: number): void {
    if (!Number.isInteger(position) || position < 0 || position > this.bytes.length) {
      throw new Error("mpcParams: seek outside zkey");
    }
    this.pos = position;
  }
}

const HEADER_SECTION = 2;
const CONTRIBUTIONS_SECTION = 10;
const CS_HASH_LENGTH = 64;
const TRANSCRIPT_LENGTH = 64;
const MAX_SECTIONS = 64;

const curvePromises = new Map<number, Promise<Curve>>();

function getCurve(n8q: number): Promise<Curve> {
  let promise = curvePromises.get(n8q);
  if (!promise) {
    if (n8q === 32) {
      promise = buildBn128(true) as Promise<Curve>;
    } else if (n8q === 48) {
      promise = buildBls12381(true) as Promise<Curve>;
    } else {
      throw new Error(`mpcParams: unsupported curve field width (${n8q} bytes)`);
    }
    curvePromises.set(n8q, promise);
  }
  return promise;
}

function readSections(reader: ByteReader): Map<number, Section> {
  const magic = new TextDecoder().decode(reader.readBytes(4));
  if (magic !== "zkey") throw new Error("mpcParams: not a zkey file");
  reader.readU32();
  const count = reader.readU32();
  if (count > MAX_SECTIONS) throw new Error("mpcParams: too many sections");

  const sections = new Map<number, Section>();
  for (let index = 0; index < count; index++) {
    const type = reader.readU32();
    const size = reader.readU64();
    const start = reader.pos;
    reader.seek(start + size);
    if ((type === HEADER_SECTION || type === CONTRIBUTIONS_SECTION) && sections.has(type)) {
      throw new Error(`mpcParams: duplicated section ${type}`);
    }
    if (!sections.has(type)) sections.set(type, { start, size });
  }
  return sections;
}

function consumeParameters(reader: ByteReader, length: number, sectionEnd: number): void {
  const start = reader.pos;
  if (start + length > sectionEnd) {
    throw new Error("mpcParams: contribution parameters exceed the section");
  }
  let previousType = 0;
  while (reader.pos - start < length) {
    const type = reader.readBytes(1)[0];
    if (type <= previousType) throw new Error("mpcParams: contribution parameters not sorted");
    previousType = type;
    if (type === 1 || type === 3) {
      const valueLength = reader.readBytes(1)[0];
      reader.readBytes(valueLength);
    } else if (type === 2) {
      reader.readBytes(1);
    } else {
      throw new Error("mpcParams: unknown contribution parameter");
    }
  }
  if (reader.pos - start !== length) {
    throw new Error("mpcParams: contribution parameters overran their length");
  }
}

function contributionHash(
  curve: Curve,
  deltaAfter: Uint8Array,
  g1s: Uint8Array,
  g1sx: Uint8Array,
  g2spx: Uint8Array,
  transcript: Uint8Array,
): string {
  const hash = createHash("blake2b512");
  const g1 = new Uint8Array(curve.G1.F.n8 * 2);
  for (const encoded of [deltaAfter, g1s, g1sx]) {
    curve.G1.toRprUncompressed(g1, 0, curve.G1.fromRprLEM(encoded, 0));
    hash.update(g1);
  }
  const g2 = new Uint8Array(curve.G2.F.n8 * 2);
  curve.G2.toRprUncompressed(g2, 0, curve.G2.fromRprLEM(g2spx, 0));
  hash.update(g2);
  hash.update(transcript);
  return `0x${hash.digest("hex")}`;
}

function toHex(bytes: Uint8Array): string {
  return `0x${Buffer.from(bytes).toString("hex")}`;
}

export async function parseMpcParams(
  zkey: Uint8Array,
  options: ParseMpcParamsOptions,
): Promise<MpcParams> {
  if (!Number.isInteger(options.maxContributions) || options.maxContributions < 0) {
    throw new Error("mpcParams: maxContributions must be a non-negative integer");
  }

  const reader = new ByteReader(zkey);
  const sections = readSections(reader);
  const header = sections.get(HEADER_SECTION);
  const contributions = sections.get(CONTRIBUTIONS_SECTION);
  if (!header) throw new Error("mpcParams: missing header section");
  if (!contributions) throw new Error("mpcParams: missing contributions section");

  reader.seek(header.start);
  const n8q = reader.readU32();
  if (n8q !== 32 && n8q !== 48) {
    throw new Error(`mpcParams: unsupported curve field width (${n8q} bytes)`);
  }
  const curve = await getCurve(n8q);
  const g1Size = n8q * 2;
  const g2Size = n8q * 4;

  reader.seek(contributions.start);
  const sectionEnd = contributions.start + contributions.size;
  const csHash = reader.readBytes(CS_HASH_LENGTH);
  const count = reader.readU32();
  if (count > options.maxContributions) {
    throw new Error("mpcParams: contribution count exceeds the allowed maximum");
  }

  const result: ContributionDigest[] = [];
  for (let index = 0; index < count; index++) {
    const deltaAfter = reader.readBytes(g1Size);
    const g1s = reader.readBytes(g1Size);
    const g1sx = reader.readBytes(g1Size);
    const g2spx = reader.readBytes(g2Size);
    const transcript = reader.readBytes(TRANSCRIPT_LENGTH);
    const type = reader.readU32();
    const parameterLength = reader.readU32();
    consumeParameters(reader, parameterLength, sectionEnd);
    result.push({
      type,
      hash: () => contributionHash(curve, deltaAfter, g1s, g1sx, g2spx, transcript),
    });
  }
  if (reader.pos !== sectionEnd) {
    throw new Error("mpcParams: trailing bytes after the contribution list");
  }
  return { csHash: toHex(csHash), contributions: result };
}
