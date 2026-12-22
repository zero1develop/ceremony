import { createHash } from "node:crypto";

// This schema and its canonical hashing rules mirror
// ../circuits/scripts/ceremony-transcript.ts. Keep them byte-for-byte
// compatible so the independently published circuits verifier can consume the
// transcript emitted by this repository.
export const TRANSCRIPT_VERSION = 2;
export const TRANSCRIPT_V3_VERSION = 3;
const SHA256 = /^(?:0x)?[0-9a-f]{64}$/i;
const CONTRIBUTION_HASH = /^(?:0x)?[0-9a-f]{128}$/i;

export interface CeremonyCircuit {
  circuitId: string;
  initialZkeyHash: string;
  finalZkeyHash: string;
  finalZkeyPath: string;
  beaconContributionHash: string;
  verificationKey: unknown;
}

export interface TranscriptReceipt {
  circuitId: string;
  participantId: string;
  contributionIndex: number;
  contributionType: "participant" | "beacon";
  inputZkeyHash: string;
  outputZkeyHash: string;
  contributionHash: string;
  clientContributionHash: string | null;
  serverContributionHash: string;
  previousContributionHash: string | null;
  chainHash: string;
  timestamp: number;
  beaconValueHash?: string;
}

export interface BeaconMetadata {
  source: string;
  value: string;
  iterations: number;
  announcedAt: number;
  valuePublishedAt: number;
  appliedAt: number;
}

export interface TranscriptV2 {
  version: number;
  ceremonyId: string;
  participantOrder?: string[];
  participantOrderByCircuit?: Record<string, string[]>;
  circuits: CeremonyCircuit[];
  receipts: TranscriptReceipt[];
  beacon: BeaconMetadata;
  transcriptDigest: string;
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function sha256Text(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizeDigest(value: string): string {
  if (!SHA256.test(value)) throw new Error(`invalid SHA-256 digest: ${value}`);
  return value.replace(/^0x/i, "").toLowerCase();
}

export function normalizeContributionHash(value: string): string {
  if (!CONTRIBUTION_HASH.test(value)) {
    throw new Error(`invalid snarkjs contribution hash: ${value}`);
  }
  return value.replace(/^0x/i, "").toLowerCase();
}

export function receiptChainHash(receipt: TranscriptReceipt): string {
  const { chainHash: _chainHash, ...payload } = receipt;
  return sha256Text(canonicalJson(payload));
}

export function transcriptDigest(transcript: TranscriptV2): string {
  const { transcriptDigest: _digest, ...payload } = transcript;
  return sha256Text(canonicalJson(payload));
}

export function beaconValueHash(beacon: BeaconMetadata): string {
  return sha256Text(beacon.value);
}

function requireNonEmpty(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${field} must be a non-empty string`);
  }
}

// Same structural checks as the circuits repository. Running these before the
// file is published prevents finalize from ever claiming success with a v2
// transcript that the independent verifier will reject immediately.
export function validateTranscriptStructure(
  transcript: TranscriptV2,
  expectedCircuitIds: ReadonlySet<string>,
): void {
  if (transcript.version !== TRANSCRIPT_VERSION && transcript.version !== TRANSCRIPT_V3_VERSION) {
    throw new Error(
      `unsupported transcript version ${transcript.version}; expected ${TRANSCRIPT_VERSION}`,
    );
  }
  requireNonEmpty(transcript.ceremonyId, "ceremonyId");
  if (transcript.version === TRANSCRIPT_VERSION) {
    if (!Array.isArray(transcript.participantOrder) || transcript.participantOrder.length === 0) {
      throw new Error("participantOrder must contain at least one participant");
    }
    if (new Set(transcript.participantOrder).size !== transcript.participantOrder.length) {
      throw new Error("participantOrder contains duplicates");
    }
  } else if (!transcript.participantOrderByCircuit || typeof transcript.participantOrderByCircuit !== "object") {
    throw new Error("participantOrderByCircuit is required for transcript v3");
  }
  requireNonEmpty(transcript.beacon.source, "beacon.source");
  requireNonEmpty(transcript.beacon.value, "beacon.value");
  if (!Number.isSafeInteger(transcript.beacon.iterations) || transcript.beacon.iterations <= 0) {
    throw new Error("beacon.iterations must be a positive safe integer");
  }
  if (
    transcript.beacon.announcedAt >= transcript.beacon.valuePublishedAt ||
    transcript.beacon.valuePublishedAt > transcript.beacon.appliedAt
  ) {
    throw new Error("beacon source announcement, value publication, and application are out of order");
  }
  if (normalizeDigest(transcript.transcriptDigest) !== transcriptDigest(transcript)) {
    throw new Error("transcriptDigest does not match canonical transcript contents");
  }

  const circuits = new Map(transcript.circuits.map((circuit) => [circuit.circuitId, circuit]));
  for (const id of expectedCircuitIds) {
    const circuit = circuits.get(id);
    if (!circuit) throw new Error(`missing circuit ${id}`);
    normalizeDigest(circuit.initialZkeyHash);
    normalizeDigest(circuit.finalZkeyHash);
    normalizeContributionHash(circuit.beaconContributionHash);
  }
  if (circuits.size !== expectedCircuitIds.size) throw new Error("transcript contains unknown or duplicate circuits");

  const expectedBeaconHash = beaconValueHash(transcript.beacon);
  for (const [circuitId, circuit] of circuits) {
    const receipts = transcript.receipts
      .filter((receipt) => receipt.circuitId === circuitId)
      .sort((left, right) => left.contributionIndex - right.contributionIndex);
    const participantOrder = transcript.version === TRANSCRIPT_VERSION
      ? transcript.participantOrder!
      : transcript.participantOrderByCircuit![circuitId];
    if (!Array.isArray(participantOrder) || participantOrder.length === 0) {
      throw new Error(`${circuitId}: participant order is missing or empty`);
    }
    if (new Set(participantOrder).size !== participantOrder.length) {
      throw new Error(`${circuitId}: participant order contains duplicates`);
    }
    if (receipts.length !== participantOrder.length + 1) {
      throw new Error(`${circuitId}: unexpected receipt count`);
    }
    let previousContribution: string | null = null;
    let previousOutput = normalizeDigest(circuit.initialZkeyHash);
    let previousTimestamp = 0;
    for (let offset = 0; offset < receipts.length; offset++) {
      const receipt = receipts[offset]!;
      const isBeacon = offset === receipts.length - 1;
      if (receipt.contributionIndex !== offset + 1) throw new Error(`${circuitId}: non-contiguous contribution index`);
      if (receipt.participantId !== (isBeacon ? "beacon" : participantOrder[offset]) ||
          receipt.contributionType !== (isBeacon ? "beacon" : "participant")) {
        throw new Error(`${circuitId} #${offset + 1}: unexpected participant or contribution type`);
      }
      if (normalizeDigest(receipt.inputZkeyHash) !== previousOutput) throw new Error(`${circuitId} #${offset + 1}: input zkey does not match previous output`);
      const contributionHash = normalizeContributionHash(receipt.contributionHash);
      if (normalizeContributionHash(receipt.serverContributionHash) !== contributionHash) throw new Error(`${circuitId} #${offset + 1}: recorded/server contribution hash mismatch`);
      if (receipt.clientContributionHash !== null && normalizeContributionHash(receipt.clientContributionHash) !== contributionHash) throw new Error(`${circuitId} #${offset + 1}: client/server contribution hash mismatch`);
      const recordedPrevious = receipt.previousContributionHash === null ? null : normalizeContributionHash(receipt.previousContributionHash);
      if (recordedPrevious !== previousContribution) throw new Error(`${circuitId} #${offset + 1}: previous contribution hash mismatch`);
      if (normalizeDigest(receipt.chainHash) !== receiptChainHash(receipt)) throw new Error(`${circuitId} #${offset + 1}: chainHash mismatch`);
      if (!Number.isSafeInteger(receipt.timestamp) || receipt.timestamp < previousTimestamp) throw new Error(`${circuitId} #${offset + 1}: invalid or decreasing timestamp`);
      if (isBeacon) {
        if (previousTimestamp >= transcript.beacon.valuePublishedAt) throw new Error(`${circuitId}: beacon value was not published after participant contributions`);
        if (!receipt.beaconValueHash || normalizeDigest(receipt.beaconValueHash) !== expectedBeaconHash) throw new Error(`${circuitId}: beacon value hash mismatch`);
        if (contributionHash !== normalizeContributionHash(circuit.beaconContributionHash)) throw new Error(`${circuitId}: final receipt is not the recorded beacon contribution`);
        if (receipt.timestamp !== transcript.beacon.appliedAt) throw new Error(`${circuitId}: beacon receipt timestamp differs from beacon.appliedAt`);
      } else if (receipt.beaconValueHash !== undefined) {
        throw new Error(`${circuitId} #${offset + 1}: participant receipt contains beacon metadata`);
      }
      previousContribution = contributionHash;
      previousOutput = normalizeDigest(receipt.outputZkeyHash);
      previousTimestamp = receipt.timestamp;
    }
    if (previousOutput !== normalizeDigest(circuit.finalZkeyHash)) throw new Error(`${circuitId}: final receipt output does not match final zkey hash`);
  }
}
