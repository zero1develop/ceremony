import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { loadEnvConfig } from "@next/env";
import {
  applyBeacon,
  exportVerificationKey,
  type Groth16VerificationKey,
  verify,
  verifyChainForCircuit,
} from "@wonderland/cabure-crypto";

import { getEndDateDeadlineMs } from "@/lib/ceremony-state";
import { parseMpcParams } from "@/lib/mpc-params";
import { getJson, listRangeBatched, setJson } from "@/lib/kv-store";
import { ceremonyConfig } from "../ceremony.config";
import {
  TRANSCRIPT_VERSION,
  beaconValueHash,
  receiptChainHash,
  transcriptDigest,
  validateTranscriptStructure,
  type BeaconMetadata,
  type TranscriptReceipt,
  type TranscriptV2,
} from "./ceremony-transcript";

// snarkjs/fastfile writes circuit data to temp files and does not always close
// file handles explicitly. Node 25+ treats GC-collected handles as a hard
// error instead of a deprecation warning. Suppress it here since the data has
// already been read and processed by the time GC fires.
//
// This handler does not touch the manifest. Earlier versions cleared the
// finalization seal from here and from SIGINT/SIGTERM, but that made the signal
// handler a second writer racing the main thread around the beaconApplied write.
// The seal is now cleared only from the main catch path (in-process failures).
// An abrupt stop leaves the ceremony sealed on purpose; the operator recovers
// with finalize --force or reset:ceremony (see isCeremonyActive).
process.on("uncaughtException", (error: NodeJS.ErrnoException) => {
  if (
    error.code === "ERR_INVALID_STATE" &&
    error.message.includes("FileHandle")
  ) {
    return;
  }
  console.error(error);
  process.exit(1);
});

const DEFAULT_BEACON_API_URL = "https://ethereum-beacon-api.publicnode.com";

interface CircuitState {
  id: string;
  totalContributions: number;
  latestContributionHash: string | null;
  chainHash: string;
  queue: Array<{ participantId: string; joinedAt: number }>;
  currentZkeyPath: string;
  currentZkeyUrl: string;
  initialZkeyHash: string;
  initialZkeyUrl: string;
}

interface ManifestState {
  ceremonyName: string;
  targetContributions: number;
  endDate: string | null;
  startedAt: number;
  circuits: Array<{ id: string }>;
  // Resolved beacon, persisted at seal time (beaconHash is 0x-prefixed). A
  // recovery run reuses it so the beacon is locked once finalization starts and
  // cannot be re-rolled. Cleared only by reset:ceremony.
  beaconHash?: string;
  beaconSource?: string;
  beaconSlot?: number;
  beaconApplied?: boolean;
  finalizingAt?: number;
  finalizeId?: string;
  finalizedAt?: number;
}

interface ContributionReceipt {
  circuitId: string;
  participantId: string;
  contributionIndex: number;
  contributionType: "participant";
  inputZkeyHash: string;
  outputZkeyHash: string;
  contributionHash: string;
  clientContributionHash: string | null;
  // Server-recomputed Blake2b hash (snarkjs hashPubKey) of the contribution.
  // The finalize re-walk matches the final zkey's embedded hashes against this.
  serverContributionHash: string;
  previousContributionHash: string | null;
  chainHash: string;
  timestamp: number;
}

const BEACON_ITERATIONS_EXP = 10;
const ETHEREUM_BEACON_GENESIS_UNIX_SECONDS = 1_606_824_023;
const ETHEREUM_SLOT_SECONDS = 12;

const PUBLISHED_OUTPUT_RELATIVE_DIR = "public/finalize";

interface ResolvedBeacon {
  hex: string;
  source: string;
  slot?: number;
}

interface BeaconReceiptInput {
  circuitId: string;
  inputZkeyHash: string;
  previousContributionHash: string;
  contributionIndex: number;
  contributionHash: string;
  finalZkeyHash: string;
}

interface LocalFinalizeCheckpoint {
  version: 1;
  ceremonyName: string;
  snapshotHash: string;
  beacon: ResolvedBeacon;
  circuits: TranscriptV2["circuits"];
  beaconReceiptInputs: BeaconReceiptInput[];
}

async function readLocalCheckpoint(
  checkpointPath: string,
): Promise<LocalFinalizeCheckpoint | null> {
  try {
    const parsed = JSON.parse(
      await readFile(checkpointPath, "utf8"),
    ) as LocalFinalizeCheckpoint;
    return parsed.version === 1 ? parsed : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    console.warn("Ignoring unreadable local finalize checkpoint.");
    return null;
  }
}

async function reusableLocalCircuit(
  outputDir: string,
  summary: TranscriptV2["circuits"][number],
): Promise<boolean> {
  try {
    const [zkey, vkeyText] = await Promise.all([
      readFile(path.join(outputDir, `${summary.circuitId}.final.zkey`)),
      readFile(path.join(outputDir, `${summary.circuitId}.vkey.json`), "utf8"),
    ]);
    return (
      sha256hex(zkey) === summary.finalZkeyHash &&
      JSON.stringify(JSON.parse(vkeyText)) ===
        JSON.stringify(summary.verificationKey)
    );
  } catch {
    return false;
  }
}

function parseBeaconFlag(): string | null {
  const idx = process.argv.indexOf("--beacon");
  if (idx === -1) return null;
  const value = process.argv[idx + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(
      "--beacon requires a hex value (e.g. --beacon 0xabc123...)",
    );
  }
  const hex = value.startsWith("0x") ? value.slice(2) : value;
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length < 64) {
    throw new Error(
      "Invalid beacon: provide at least 32 bytes of hex (e.g. --beacon 0x<64 hex chars>)",
    );
  }
  return hex;
}

function parseBeaconSlotFlag(): number | null {
  const idx = process.argv.indexOf("--beacon-slot");
  if (idx === -1) return null;
  const value = process.argv[idx + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(
      "--beacon-slot requires a slot number (e.g. --beacon-slot 7325000)",
    );
  }
  const slot = parseInt(value, 10);
  if (isNaN(slot) || slot <= 0) {
    throw new Error("Invalid beacon slot: provide a positive integer.");
  }
  return slot;
}

async function fetchRandaoReveal(
  slotOrTag: string,
): Promise<{ hex: string; slot: number }> {
  const beaconApiUrl =
    process.env.BEACON_API_URL?.trim() || DEFAULT_BEACON_API_URL;
  const url = `${beaconApiUrl}/eth/v2/beacon/blocks/${slotOrTag}`;

  console.log(`  Fetching RANDAO reveal from ${url}`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch beacon block (${slotOrTag}): ${response.status} ${response.statusText}. ` +
        "Set BEACON_API_URL to use a different beacon node.",
    );
  }

  const json = (await response.json()) as {
    data: {
      message: {
        slot: string;
        body: { randao_reveal: string };
      };
    };
  };

  const randaoReveal = json.data?.message?.body?.randao_reveal;
  const resolvedSlot = Number(json.data?.message?.slot);

  if (!randaoReveal) {
    throw new Error(`No RANDAO reveal found in beacon block at ${slotOrTag}.`);
  }

  // The slot is operator-facing provenance and gets persisted in the manifest.
  // Reject a malformed response here so finalization fails early instead of
  // writing NaN (which JSON serializes to null) into the seal and transcript.
  if (!Number.isInteger(resolvedSlot) || resolvedSlot < 0) {
    throw new Error(`Beacon block at ${slotOrTag} returned an invalid slot.`);
  }

  const hex = randaoReveal.startsWith("0x")
    ? randaoReveal.slice(2)
    : randaoReveal;

  return { hex, slot: resolvedSlot };
}

// Precedence: an explicit --beacon/--beacon-slot flag (operator override) wins,
// then a persisted beacon from an interrupted run (reuse, so recovery is
// reproducible and never re-rolls), then --random-beacon, then the publicly
// committed configured slot (falling back to latest finalized). The persisted beacon sits below the explicit flags so an
// operator can still force a different value on recovery, but above everything
// that would fetch a fresh one.
async function resolveBeacon(
  persisted: ResolvedBeacon | null,
  useRecentSlotByDefault = false,
): Promise<ResolvedBeacon> {
  const explicitHex = parseBeaconFlag();
  if (explicitHex) {
    return { hex: explicitHex, source: "user-supplied (--beacon)" };
  }

  const explicitSlot = parseBeaconSlotFlag();
  if (explicitSlot) {
    console.log(
      `Resolving beacon from Ethereum beacon chain slot ${explicitSlot}...`,
    );
    const { hex, slot } = await fetchRandaoReveal(String(explicitSlot));
    return {
      hex,
      source: `RANDAO reveal from Ethereum beacon chain slot ${slot}`,
      slot,
    };
  }

  if (persisted) {
    console.log(
      "Reusing the beacon committed by the interrupted finalize run.",
    );
    return persisted;
  }

  if (process.argv.includes("--random-beacon")) {
    return {
      hex: randomBytes(32).toString("hex"),
      source: "random (crypto.randomBytes) -- not publicly verifiable",
    };
  }

  if (useRecentSlotByDefault) {
    const targetUnixSeconds = Math.floor(Date.now() / 1000) - 60;
    const recentSlot = Math.floor(
      (targetUnixSeconds - ETHEREUM_BEACON_GENESIS_UNIX_SECONDS) /
        ETHEREUM_SLOT_SECONDS,
    );
    if (recentSlot <= 0) {
      throw new Error("Unable to calculate a valid recent Ethereum beacon slot.");
    }
    console.log(
      `No --beacon-slot supplied; resolving the slot from approximately one minute ago (${recentSlot})...`,
    );
    const { hex, slot } = await fetchRandaoReveal(String(recentSlot));
    return {
      hex,
      source: `RANDAO reveal from Ethereum beacon chain slot ${slot} (automatic one-minute lookback)`,
      slot,
    };
  }

  const committedSlot = ceremonyConfig.provenance?.beaconSlot;
  if (committedSlot) {
    console.log(
      `Resolving the pre-committed beacon from Ethereum beacon chain slot ${committedSlot}...`,
    );
    const { hex, slot } = await fetchRandaoReveal(String(committedSlot));
    return {
      hex,
      source: `Pre-committed RANDAO reveal from Ethereum beacon chain slot ${slot}`,
      slot,
    };
  }

  console.log(
    "Resolving beacon from Ethereum beacon chain (latest finalized slot)...",
  );
  const { hex, slot } = await fetchRandaoReveal("finalized");
  return {
    hex,
    source: `RANDAO reveal from Ethereum beacon chain slot ${slot}`,
    slot,
  };
}

async function readArtifact(relativePath: string): Promise<Uint8Array> {
  const fullPath = path.resolve(process.cwd(), relativePath);
  try {
    const data = await readFile(fullPath);
    return new Uint8Array(data);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(
        `Missing circuit artifact: ${relativePath}. Add it to the circuits/ folder.`,
      );
    }
    throw error;
  }
}

const DOWNLOAD_ATTEMPTS = 3;
const DOWNLOAD_IDLE_TIMEOUT_MS = 60_000;

function formatMib(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

async function downloadZkey(url: string, label: string): Promise<Uint8Array> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    let idleTimer: NodeJS.Timeout | undefined;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(
        () => controller.abort(new Error("download made no progress for 60 seconds")),
        DOWNLOAD_IDLE_TIMEOUT_MS,
      );
    };

    try {
      resetIdleTimer();
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      if (!response.body) {
        throw new Error("response body is empty");
      }

      const contentLength = Number(response.headers.get("content-length")) || 0;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let downloaded = 0;
      let lastPrintedAt = 0;
      const startedAt = Date.now();

      const printProgress = (complete = false) => {
        const now = Date.now();
        if (!complete && now - lastPrintedAt < 1_000) return;
        lastPrintedAt = now;
        const elapsedSeconds = Math.max((now - startedAt) / 1_000, 0.001);
        const speed = downloaded / elapsedSeconds;
        const size = contentLength
          ? `${formatMib(downloaded)} / ${formatMib(contentLength)} (${Math.min(100, (downloaded / contentLength) * 100).toFixed(1)}%)`
          : formatMib(downloaded);
        process.stdout.write(
          `\r  ${label}: ${size}, ${formatMib(speed)}/s${complete ? "\n" : ""}`,
        );
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdleTimer();
        chunks.push(value);
        downloaded += value.byteLength;
        printProgress();
      }
      printProgress(true);

      if (contentLength && downloaded !== contentLength) {
        throw new Error(
          `incomplete response: expected ${contentLength} bytes, received ${downloaded}`,
        );
      }

      const result = new Uint8Array(downloaded);
      let offset = 0;
      for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return result;
    } catch (error) {
      lastError = error;
      process.stdout.write("\n");
      const message = error instanceof Error ? error.message : String(error);
      if (attempt < DOWNLOAD_ATTEMPTS) {
        console.warn(
          `  ${label} failed (${message}); retrying (${attempt + 1}/${DOWNLOAD_ATTEMPTS})...`,
        );
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Failed to download ${label} after ${DOWNLOAD_ATTEMPTS} attempts: ${message}`);
}

// Must match how init-ceremony records the genesis hash, so the integrity
// check below compares like for like.
function sha256hex(data: Uint8Array): string {
  return `0x${createHash("sha256").update(data).digest("hex")}`;
}

function beaconPublicationTimeMs(beacon: ResolvedBeacon): number {
  if (beacon.slot === undefined) {
    throw new Error(
      "The transcript requires an Ethereum beacon slot so its publication time can be verified. " +
        "Finalize with --beacon-slot (or the configured committed slot), not --beacon/--random-beacon.",
    );
  }
  return (
    ETHEREUM_BEACON_GENESIS_UNIX_SECONDS +
    beacon.slot * ETHEREUM_SLOT_SECONDS
  ) * 1000;
}

function participantOrderForAllCircuits(
  receipts: ContributionReceipt[],
  circuitIds: string[],
): string[] {
  const orders = circuitIds.map((circuitId) =>
    receipts
      .filter((receipt) => receipt.circuitId === circuitId)
      .sort((left, right) => left.contributionIndex - right.contributionIndex)
      .map((receipt) => receipt.participantId),
  );
  const participantOrder = orders[0] ?? [];
  if (participantOrder.length === 0) throw new Error("Transcript v2 requires at least one participant.");
  if (new Set(participantOrder).size !== participantOrder.length) {
    throw new Error("A participant appears more than once in the ceremony participant order.");
  }
  const expected = JSON.stringify(participantOrder);
  for (let index = 0; index < orders.length; index++) {
    if (JSON.stringify(orders[index]) !== expected) {
      throw new Error(`Circuit ${circuitIds[index]} does not have the same participant order as ${circuitIds[0]}. A complete v2 transcript cannot be produced from a partial participant run.`);
    }
  }
  return participantOrder;
}

// Format a manifest timestamp for an operator message. The manifest comes from
// KV JSON with no runtime validation, so a corrupted or hand-edited value must
// not throw here and hide the message it is part of. A finite number can still
// be out of Date's range, which makes an Invalid Date whose toISOString raises,
// so check the constructed date before formatting.
function formatSealTime(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  return "an unknown time";
}

// Read every circuit's state from KV. Called for the readiness check, then
// again after sealing to pick up contributions that landed just before it.
async function loadCircuitStates(
  circuitConfigs: Array<{ id: string }>,
  circuitStatePrefix: string,
): Promise<CircuitState[]> {
  return await Promise.all(
    circuitConfigs.map(async (c) => {
      const state = await getJson<CircuitState>(
        `${circuitStatePrefix}:${c.id}`,
      );
      if (!state) {
        throw new Error(
          `Missing circuit state for ${c.id}. Run init:ceremony.`,
        );
      }
      return state;
    }),
  );
}

// Seal the ceremony and commit the beacon in one manifest write.
// isCeremonyActive returns false once finalizingAt is set, so the API stops
// accepting work. finalizeId tags the seal so only this run can clear it (see
// reopenCeremony). The beacon is committed in the same write, which locks it: a
// recovery run reuses it instead of re-rolling. The local `manifest` is updated
// to match, because the ownership re-reads later fall back to it on a transient
// null read and would otherwise misreport a --force takeover.
async function sealCeremony(
  manifestPath: string,
  manifest: ManifestState,
  beacon: ResolvedBeacon,
): Promise<{ finalizeId: string }> {
  const finalizingAt = Date.now();
  const finalizeId = randomUUID();
  const sealed: ManifestState = {
    ...manifest,
    finalizingAt,
    finalizeId,
    beaconHash: `0x${beacon.hex}`,
    beaconSource: beacon.source,
    // Write the slot unconditionally (setJson drops an undefined value): a
    // recovery run that switches to a slotless beacon must clear a slot left
    // over from the prior seal, not inherit it via the ...manifest spread.
    beaconSlot: beacon.slot,
  };
  await setJson(manifestPath, sealed);
  Object.assign(manifest, sealed);
  return { finalizeId };
}

async function main() {
  loadEnvConfig(process.cwd(), true);

  const localOnly = process.argv.includes("--local-only");
  const outputRelativeDir = PUBLISHED_OUTPUT_RELATIVE_DIR;
  const outputDir = path.resolve(process.cwd(), outputRelativeDir);
  const checkpointPath = path.join(
    outputDir,
    ".local-finalize-checkpoint.json",
  );
  const existingLocalCheckpoint = localOnly
    ? await readLocalCheckpoint(checkpointPath)
    : null;

  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) {
    throw new Error(
      "KV_REST_API_URL and KV_REST_API_TOKEN are required. Pull env vars from Vercel or set them in .env/.env.local.",
    );
  }

  const { storage, circuits: circuitConfigs } = ceremonyConfig;

  const manifest = await getJson<ManifestState>(storage.manifestPath);
  if (!manifest) {
    throw new Error("Ceremony not initialized. Run init:ceremony first.");
  }

  if (manifest.beaconApplied && !localOnly) {
    throw new Error(
      "Ceremony already finalized. Beacon was applied on " +
        new Date(manifest.finalizedAt ?? 0).toISOString(),
    );
  }
  if (manifest.beaconApplied && localOnly) {
    console.warn(
      "Local-only simulation is reading a ceremony already marked finalized; server state will not be changed.\n",
    );
  }

  const initialStates = await loadCircuitStates(
    circuitConfigs,
    storage.circuitStatePrefix,
  );

  const initialTotal = initialStates.reduce(
    (sum, c) => sum + c.totalContributions,
    0,
  );
  const totalTarget = circuitConfigs.reduce(
    (sum, c) => sum + c.targetContributions,
    0,
  );

  if (initialTotal === 0) {
    throw new Error(
      "No contributions have been made. Cannot finalize an empty ceremony.",
    );
  }

  const incompleteCircuits = circuitConfigs
    .map((config) => {
      const state = initialStates.find((s) => s.id === config.id);
      return {
        id: config.id,
        total: state?.totalContributions ?? 0,
        target: config.targetContributions,
      };
    })
    .filter((c) => c.total < c.target);

  const endDateMs = getEndDateDeadlineMs(manifest.endDate);
  const deadlinePassed = endDateMs !== null && Date.now() > endDateMs;
  const ceremonyActive =
    incompleteCircuits.length > 0 && (endDateMs === null || !deadlinePassed);

  const force = process.argv.includes("--force");
  if (ceremonyActive) {
    const deadlineLine =
      endDateMs === null
        ? "Deadline: not configured"
        : `Deadline: ${deadlinePassed ? "passed" : "not passed"} (${manifest.endDate})`;
    const incompleteLine =
      incompleteCircuits.length > 0
        ? `Incomplete circuits: ${incompleteCircuits
            .map((c) => `${c.id}: ${c.total}/${c.target}`)
            .join(", ")}`
        : null;
    const statusLines = [
      `Progress: ${initialTotal}/${totalTarget} contributions`,
      deadlineLine,
      ...(incompleteLine ? [incompleteLine] : []),
    ];

    if (!force) {
      throw new Error(
        [
          "Ceremony is not ready to finalize.",
          ...statusLines,
          "Use --force to finalize before these conditions are met.",
        ].join("\n"),
      );
    }

    console.warn(
      [
        "Warning: finalizing early because --force was provided.",
        ...statusLines,
        "",
      ].join("\n"),
    );
  }

  // Concurrent finalization is not supported. --force is a single-operator
  // recovery override (take over a crashed run's seal), not a way to run two
  // finalizers at once. The guard below blocks the accidental case; the
  // finalizeId ownership checks elsewhere are best-effort hygiene, not atomic
  // guarantees. If two finalizers are forced to run together they can race on
  // manifest writes (non-atomic read-modify-write over KV) — recover with
  // reset:ceremony.
  //
  // Refuse to start if the ceremony is already sealed by a finalize run
  // (finalizingAt set). The seal never expires, so this also catches a run that
  // crashed earlier. --force takes over the seal (writes a fresh finalizeId
  // below) and resumes; reset:ceremony is the other recovery path.
  if (!localOnly && !force && manifest.finalizingAt !== undefined) {
    throw new Error(
      "Finalization is already in progress or was interrupted (sealed " +
        formatSealTime(manifest.finalizingAt) +
        "). Pass --force to take over and resume, or run reset:ceremony.",
    );
  }

  // Resolve the beacon before sealing. A prior interrupted run that already
  // sealed has its beacon in the manifest; reuse it so recovery reproduces the
  // same value and cannot re-roll. A fresh run resolves now and persists it with
  // the seal below. Resolving first also means a beacon-fetch failure leaves the
  // ceremony unsealed, with nothing to recover.
  const persistedBeacon: ResolvedBeacon | null = manifest.beaconHash
    ? {
        hex: manifest.beaconHash.replace(/^0x/, ""),
        source: manifest.beaconSource ?? "persisted beacon",
        slot: manifest.beaconSlot,
      }
    : null;
  const beacon = await resolveBeacon(
    localOnly ? (existingLocalCheckpoint?.beacon ?? null) : persistedBeacon,
    localOnly && existingLocalCheckpoint === null,
  );

  console.log(`Beacon source: ${beacon.source}`);
  if (beacon.slot !== undefined) {
    console.log(`Beacon slot:   ${beacon.slot}`);
  }
  console.log(`Beacon value:  0x${beacon.hex}`);
  console.log();

  // A production run seals the server before taking its final snapshot. The
  // local-only command deliberately performs no writes: it is a read-only
  // simulation over the current Redis/R2 snapshot and publishes only to disk.
  const finalizeId = localOnly
    ? null
    : (await sealCeremony(storage.manifestPath, manifest, beacon)).finalizeId;
  if (localOnly) {
    console.log(
      `Local-only mode: Redis and R2 are read-only; artifacts will be written to ${outputRelativeDir}.\n`,
    );
  }

  // Reopen if this run fails before finalizing. Clear the seal only while it is
  // still ours and not yet permanent: bail if beaconApplied is set or finalizeId
  // changed (a --force run took over). The persisted beacon is left in place so
  // a later finalize reuses it — the beacon stays locked across reopens and is
  // cleared only by reset:ceremony.
  const reopenCeremony = async () => {
    if (localOnly || finalizeId === null) return;
    const latest =
      (await getJson<ManifestState>(storage.manifestPath)) ?? manifest;
    if (latest.beaconApplied || latest.finalizeId !== finalizeId) return;
    const reopened = { ...latest };
    delete reopened.finalizingAt;
    delete reopened.finalizeId;
    await setJson(storage.manifestPath, reopened);
  };

  try {
    const circuitStates = await loadCircuitStates(
      circuitConfigs,
      storage.circuitStatePrefix,
    );
    const totalContributions = circuitStates.reduce(
      (sum, c) => sum + c.totalContributions,
      0,
    );

    const beaconHex = beacon.hex;
    const recordedReceipts = await listRangeBatched<ContributionReceipt>(
      storage.receiptsPath,
    );
    const participantOrder = localOnly
      ? null
      : participantOrderForAllCircuits(
          recordedReceipts,
          circuitConfigs.map((circuit) => circuit.id),
        );
    const valuePublishedAt = beaconPublicationTimeMs(beacon);
    if (manifest.startedAt >= valuePublishedAt) {
      throw new Error(
        "The selected beacon slot predates the public ceremony announcement/initialization. " +
          "Choose a slot after all participant contributions.",
      );
    }

    await mkdir(outputDir, { recursive: true });

    const snapshotHash = sha256hex(
      Buffer.from(
        JSON.stringify({
          ceremonyName: manifest.ceremonyName,
          circuits: circuitStates.map((state) => ({
            id: state.id,
            totalContributions: state.totalContributions,
            latestContributionHash: state.latestContributionHash,
            initialZkeyHash: state.initialZkeyHash,
            chainHash: state.chainHash,
            currentZkeyUrl: state.currentZkeyUrl,
          })),
          receipts: recordedReceipts,
        }),
      ),
    );
    const checkpointMatches =
      localOnly &&
      existingLocalCheckpoint?.ceremonyName === manifest.ceremonyName &&
      existingLocalCheckpoint.snapshotHash === snapshotHash &&
      existingLocalCheckpoint.beacon.hex === beacon.hex &&
      existingLocalCheckpoint.beacon.slot === beacon.slot;
    const circuitSummaries: TranscriptV2["circuits"] = checkpointMatches
      ? [...existingLocalCheckpoint.circuits]
      : [];
    const participantTranscriptReceipts: TranscriptReceipt[] = [
      ...recordedReceipts,
    ];
    const beaconReceiptInputs: BeaconReceiptInput[] = checkpointMatches
      ? [...existingLocalCheckpoint.beaconReceiptInputs]
      : [];

    const saveLocalCheckpoint = async () => {
      if (!localOnly) return;
      const checkpoint: LocalFinalizeCheckpoint = {
        version: 1,
        ceremonyName: manifest.ceremonyName,
        snapshotHash,
        beacon,
        circuits: circuitSummaries,
        beaconReceiptInputs,
      };
      await writeFile(checkpointPath, JSON.stringify(checkpoint, null, 2));
    };

    if (checkpointMatches && circuitSummaries.length > 0) {
      console.log(
        `Resuming local finalization from checkpoint (${circuitSummaries.length} circuit(s) recorded).\n`,
      );
    } else if (localOnly && existingLocalCheckpoint) {
      console.log(
        "Local checkpoint does not match the beacon or current online snapshot; starting a fresh local pass.\n",
      );
    }

    for (const circuitConfig of circuitConfigs) {
      const state = circuitStates.find((s) => s.id === circuitConfig.id)!;

      if (state.totalContributions === 0) {
        console.log(
          `Skipping ${circuitConfig.id} — no contributions received.`,
        );
        continue;
      }

      const completedIndex = circuitSummaries.findIndex(
        (summary) => summary.circuitId === circuitConfig.id,
      );
      if (
        completedIndex !== -1 &&
        (await reusableLocalCircuit(outputDir, circuitSummaries[completedIndex]!))
      ) {
        console.log(
          `[${circuitConfig.id}] Reusing verified local finalization artifacts.`,
        );
        continue;
      }
      if (completedIndex !== -1) {
        circuitSummaries.splice(completedIndex, 1);
        const inputIndex = beaconReceiptInputs.findIndex(
          (input) => input.circuitId === circuitConfig.id,
        );
        if (inputIndex !== -1) beaconReceiptInputs.splice(inputIndex, 1);
      }

      console.log(
        `[${circuitConfig.id}] Finalizing (${state.totalContributions} contributions)...`,
      );

      console.log(`  Downloading current zkey...`);
      const currentZkey = await downloadZkey(
        state.currentZkeyUrl,
        `${circuitConfig.id} current zkey`,
      );

      console.log(`  Loading circuit artifacts for verification...`);
      const r1cs = await readArtifact(circuitConfig.artifacts.r1csPath);
      const ptau = await readArtifact(circuitConfig.artifacts.ptauPath);

      // H-1: verify the whole chain from the pinned genesis to the latest zkey
      // BEFORE applying the beacon. The beacon is irreversible, so an invalid
      // chain has to be caught first — verifying only the post-beacon zkey (the
      // old order) cannot tell whether the chain that fed it was honest.
      if (!state.initialZkeyUrl || !state.initialZkeyHash) {
        throw new Error(
          `Circuit ${circuitConfig.id} has no pinned genesis (initialZkeyUrl/Hash). ` +
            "It was initialized before genesis pinning; re-run init:ceremony.",
        );
      }

      console.log(`  Downloading pinned genesis zkey...`);
      const genesisZkey = await downloadZkey(
        state.initialZkeyUrl,
        `${circuitConfig.id} genesis zkey`,
      );

      // The chain is only as trustworthy as the genesis we root it in. Confirm
      // the downloaded genesis still matches the hash pinned at init, so a
      // swapped blob cannot pass the chain check.
      const genesisHash = sha256hex(genesisZkey);
      if (genesisHash !== state.initialZkeyHash) {
        throw new Error(
          `Genesis zkey for ${circuitConfig.id} does not match the hash pinned at ` +
            `init. Expected ${state.initialZkeyHash}, got ${genesisHash}.`,
        );
      }

      console.log(`  Verifying contribution chain (genesis → latest)...`);
      const chainValid = await verifyChainForCircuit(
        r1cs,
        ptau,
        genesisZkey,
        currentZkey,
      );
      if (!chainValid) {
        throw new Error(
          `Contribution chain for ${circuitConfig.id} failed verification. ` +
            "Refusing to apply the beacon to an invalid chain.",
        );
      }
      console.log(`  Chain verification passed.`);

      // C-1: the chain verify above proves current.zkey is SOME valid chain from
      // the genesis, not that it is the one we recorded. An attacker with blob
      // write but no KV access (leaked R2 credentials) could overwrite
      // current.zkey with a self-generated chain and pass it. Close that by
      // re-walking the embedded list and matching each step's hash against the
      // receipts in KV, which that attacker cannot reach. Forging a chain that
      // still reproduces every recorded hash is a Blake2b second preimage.
      console.log(`  Re-walking the recorded contribution chain...`);
      const circuitRecordedReceipts = recordedReceipts
        .filter((r) => r.circuitId === circuitConfig.id)
        .sort((a, b) => a.contributionIndex - b.contributionIndex);

      if (circuitRecordedReceipts.length !== state.totalContributions) {
        throw new Error(
          `Recorded receipts for ${circuitConfig.id} (${circuitRecordedReceipts.length}) ` +
            `do not match the circuit's contribution count (${state.totalContributions}).`,
        );
      }

      const embedded = await parseMpcParams(currentZkey, {
        maxContributions: state.totalContributions,
      });
      if (embedded.contributions.length !== state.totalContributions) {
        throw new Error(
          `Final zkey for ${circuitConfig.id} embeds ` +
            `${embedded.contributions.length} contributions, but ` +
            `${state.totalContributions} were recorded.`,
        );
      }

      for (let i = 0; i < embedded.contributions.length; i++) {
        const recomputed = embedded.contributions[i].hash();
        const recorded = circuitRecordedReceipts[i].serverContributionHash;
        if (recomputed !== recorded) {
          throw new Error(
            `Contribution ${i + 1} of ${circuitConfig.id} does not match the ` +
              "recorded chain. The current zkey is not the chain that was " +
              "contributed. Refusing to finalize.",
          );
        }
      }
      console.log(`  Recorded chain re-walk passed.`);

      console.log(`  Applying beacon...`);
      const beaconResult = await applyBeacon(
        currentZkey,
        beaconHex,
        BEACON_ITERATIONS_EXP,
      );
      const finalZkey = beaconResult.zkey;
      console.log(
        `  Beacon contribution hash: ${beaconResult.contributionHash}`,
      );
      console.log(`  Final zkey hash: ${beaconResult.zkeyHash}`);

      console.log(`  Verifying finalized zkey...`);
      const isValid = await verify(r1cs, ptau, finalZkey);
      if (!isValid) {
        throw new Error(
          `Verification failed for ${circuitConfig.id}. The finalized zkey is invalid.`,
        );
      }
      console.log(`  Verification passed.`);

      console.log(`  Exporting verification key...`);
      const vkey = await exportVerificationKey(finalZkey);

      const vkeyFile = `${circuitConfig.id}.vkey.json`;
      const vkeyPath = path.join(outputDir, vkeyFile);
      await writeFile(vkeyPath, JSON.stringify(vkey, null, 2));
      console.log(`  Saved verification key to ${outputRelativeDir}/${vkeyFile}`);

      const finalZkeyFile = `${circuitConfig.id}.final.zkey`;
      const finalZkeyPath = path.join(outputDir, finalZkeyFile);
      await writeFile(finalZkeyPath, Buffer.from(finalZkey));
      console.log(`  Saved finalized zkey to ${outputRelativeDir}/${finalZkeyFile}`);

      circuitSummaries.push({
        circuitId: circuitConfig.id,
        initialZkeyHash: state.initialZkeyHash,
        finalZkeyHash: beaconResult.zkeyHash,
        finalZkeyPath: `public/finalize/${finalZkeyFile}`,
        beaconContributionHash: beaconResult.contributionHash,
        verificationKey: vkey,
      });

      const lastReceipt = circuitRecordedReceipts.at(-1)!;
      beaconReceiptInputs.push({
        circuitId: circuitConfig.id,
        inputZkeyHash: lastReceipt.outputZkeyHash,
        previousContributionHash: lastReceipt.contributionHash,
        contributionIndex: lastReceipt.contributionIndex + 1,
        contributionHash: beaconResult.contributionHash,
        finalZkeyHash: beaconResult.zkeyHash,
      });

      await saveLocalCheckpoint();
      if (typeof global.gc === "function") global.gc();

      console.log();
    }

    console.log("Generating transcript...");
    const finalizedAt = Date.now();
    const beaconMetadata: BeaconMetadata = {
      source: beacon.source,
      value: `0x${beaconHex}`,
      iterations: BEACON_ITERATIONS_EXP,
      announcedAt: manifest.startedAt,
      valuePublishedAt,
      appliedAt: finalizedAt,
    };
    const publishedBeaconValueHash = beaconValueHash(beaconMetadata);
    const beaconReceipts = beaconReceiptInputs.map((input) => {
      const receipt: TranscriptReceipt = {
        circuitId: input.circuitId,
        participantId: "beacon",
        contributionIndex: input.contributionIndex,
        contributionType: "beacon",
        inputZkeyHash: input.inputZkeyHash,
        outputZkeyHash: input.finalZkeyHash,
        contributionHash: input.contributionHash,
        clientContributionHash: null,
        serverContributionHash: input.contributionHash,
        previousContributionHash: input.previousContributionHash,
        chainHash: "",
        timestamp: finalizedAt,
        beaconValueHash: publishedBeaconValueHash,
      };
      receipt.chainHash = receiptChainHash(receipt);
      return receipt;
    });

    if (localOnly) {
      const writtenTranscripts: string[] = [];
      const participantOrderByCircuit: Record<string, string[]> = {};
      for (const summary of circuitSummaries) {
        const circuitParticipantOrder = recordedReceipts
          .filter((receipt) => receipt.circuitId === summary.circuitId)
          .sort((left, right) => left.contributionIndex - right.contributionIndex)
          .map((receipt) => receipt.participantId);
        if (circuitParticipantOrder.length === 0) {
          throw new Error(`No participant receipts found for ${summary.circuitId}.`);
        }
        participantOrderByCircuit[summary.circuitId] = circuitParticipantOrder;
        const circuitBeaconReceipt = beaconReceipts.find(
          (receipt) => receipt.circuitId === summary.circuitId,
        );
        if (!circuitBeaconReceipt) {
          throw new Error(`No local beacon receipt found for ${summary.circuitId}.`);
        }
        const transcript: TranscriptV2 = {
          version: TRANSCRIPT_VERSION,
          ceremonyId: manifest.ceremonyName,
          participantOrder: circuitParticipantOrder,
          circuits: [summary],
          receipts: [
            ...participantTranscriptReceipts.filter(
              (receipt) => receipt.circuitId === summary.circuitId,
            ),
            circuitBeaconReceipt,
          ],
          beacon: beaconMetadata,
          transcriptDigest: "",
        };
        transcript.transcriptDigest = transcriptDigest(transcript);
        validateTranscriptStructure(transcript, new Set([summary.circuitId]));
        const transcriptFile = `transcript.${summary.circuitId}.json`;
        await writeFile(
          path.join(outputDir, transcriptFile),
          JSON.stringify(transcript, null, 2),
        );
        writtenTranscripts.push(transcriptFile);
        console.log(`Transcript saved to ${outputRelativeDir}/${transcriptFile}`);
      }
      const aggregateTranscript: TranscriptV2 = {
        version: 3,
        ceremonyId: manifest.ceremonyName,
        participantOrderByCircuit,
        circuits: circuitSummaries,
        receipts: [...participantTranscriptReceipts, ...beaconReceipts],
        beacon: beaconMetadata,
        transcriptDigest: "",
      };
      aggregateTranscript.transcriptDigest = transcriptDigest(aggregateTranscript);
      validateTranscriptStructure(
        aggregateTranscript,
        new Set(circuitSummaries.map((circuit) => circuit.circuitId)),
      );
      await writeFile(
        path.join(outputDir, "transcript.json"),
        JSON.stringify(aggregateTranscript, null, 2),
      );
      console.log(`Transcript saved to ${outputRelativeDir}/transcript.json (v3 aggregate)`);
      console.log(
        `Local-only mode generated ${writtenTranscripts.length} independent v2 transcript(s); ` +
          "the v3 aggregate transcript was also created.",
      );
    } else {
      const transcript: TranscriptV2 = {
        version: TRANSCRIPT_VERSION,
        ceremonyId: manifest.ceremonyName,
        participantOrder: participantOrder!,
        circuits: circuitSummaries,
        receipts: [...participantTranscriptReceipts, ...beaconReceipts],
        beacon: beaconMetadata,
        transcriptDigest: "",
      };
      transcript.transcriptDigest = transcriptDigest(transcript);
      validateTranscriptStructure(
        transcript,
        new Set(circuitConfigs.map((circuit) => circuit.id)),
      );

      const transcriptPath = path.join(outputDir, "transcript.json");
      await writeFile(transcriptPath, JSON.stringify(transcript, null, 2));
      console.log(`Transcript saved to ${outputRelativeDir}/transcript.json`);
    }

    // Permanent seal. Written last, after every artifact, so a mid-run failure
    // leaves the ceremony unsealed for the catch to reopen. Re-read and confirm
    // the seal is still ours: if a --force run took over (different finalizeId),
    // abort instead of stamping our beacon over theirs. This is best-effort, not
    // atomic — a takeover landing between this check and the write below can
    // still be clobbered. Acceptable under the no-concurrent-finalization rule
    // documented at the start guard; recover with reset:ceremony.
    if (!localOnly) {
      const latestManifest =
        (await getJson<ManifestState>(storage.manifestPath)) ?? manifest;
      if (latestManifest.finalizeId !== finalizeId) {
        throw new Error(
          "Finalization seal was taken over by another run (--force). " +
            "Aborting this run without publishing its results.",
        );
      }
      const finalized = {
        ...latestManifest,
        beaconApplied: true,
        finalizedAt,
      };
      delete finalized.finalizingAt;
      delete finalized.finalizeId;
      await setJson(storage.manifestPath, finalized);
    }

    console.log();
    console.log(
      localOnly
        ? "=== Local ceremony simulation completed ==="
        : "=== Ceremony finalized ===",
    );
    console.log(`  Beacon:  0x${beaconHex}`);
    console.log(`  Circuits finalized: ${circuitSummaries.length}`);
    console.log(`  Total contributions: ${totalContributions}`);
    console.log(
      `  Transcript: ${outputRelativeDir}/transcript.json${localOnly ? " (v3 aggregate; per-circuit v2 files also written)" : ""}`,
    );
    console.log(`  Verification keys: ${outputRelativeDir}/*.vkey.json`);
    console.log(`  Finalized zkeys:   ${outputRelativeDir}/*.final.zkey`);
    if (localOnly) {
      console.log("  Server state: unchanged (Redis/R2 read-only)");
    }
  } catch (error) {
    // Reopen on transient failure so the ceremony does not freeze, then rethrow.
    // reopenCeremony no-ops once the seal is permanent or owned by another run.
    await reopenCeremony();
    throw error;
  }

  process.exit(0);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
