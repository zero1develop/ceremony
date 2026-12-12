import { createHash } from "node:crypto";

export interface V2ContributionReceipt {
  circuitId: string;
  participantId: string;
  contributionIndex: number;
  contributionType: "participant";
  inputZkeyHash: string;
  outputZkeyHash: string;
  contributionHash: string;
  clientContributionHash: string | null;
  serverContributionHash: string;
  previousContributionHash: string | null;
  chainHash: string;
  timestamp: number;
}

function canonicalJson(value: unknown): string {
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

function v2ChainHash(receipt: Omit<V2ContributionReceipt, "chainHash">): string {
  return createHash("sha256").update(canonicalJson(receipt)).digest("hex");
}

export function createV2Receipt(
  payload: Omit<V2ContributionReceipt, "chainHash">,
): V2ContributionReceipt {
  return { ...payload, chainHash: v2ChainHash(payload) };
}
