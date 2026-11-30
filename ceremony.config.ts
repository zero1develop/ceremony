import { defaultCopy } from "./src/copy";

export type {
  CeremonyCircuitConfig,
  CeremonyConfig,
  CeremonyCopy,
  CeremonyTierConfig,
  CircuitArtifactsConfig,
  ClientCeremonyConfig,
  ClientCircuitConfig,
  TierId,
} from "./src/types/ceremony";

import type {
  CeremonyConfig,
  ClientCeremonyConfig,
} from "./src/types/ceremony";

export function getCeremonyConfig(): CeremonyConfig {
  return ceremonyConfig;
}

export function getClientConfig(): ClientCeremonyConfig {
  const { circuits, ...rest } = ceremonyConfig;
  return {
    ...rest,
    circuits: circuits.map(({ artifacts, ...circuit }) => circuit),
  };
}

const CIRCUITS_DIR = "circuits";
const PTAU_PATH = `${CIRCUITS_DIR}/pot_final.ptau`;

export const ceremonyConfig: CeremonyConfig = {
  name: "zero1develop-ceremony-release-v1",
  slug: "zero1develop-ceremony-release-v1",
  description:
    "Contribute your randomness to strengthen the ceremony and improve system security.",
  targetContributions: 500,
  startDate: "2026-11-25T00:00:00Z",
  endDate: "2026-12-19T00:00:00Z",
  provenance: {
    circuitRepository: "https://github.com/zero1develop/circuits",
    circuitCommit: "49e743dff56208cc01e811f2f2be3e50117b073d",
    circuitTag: "ceremony-release-v1",
    // This slot contains 2026-12-20 00:00:00 UTC. Its exact slot boundary is
    // 2026-12-19 23:59:59 UTC.
    beaconTime: "2026-12-20T00:00:00Z",
    beaconSlot: 15908398,
  },
  queueTimeoutSeconds: 300,
  // A front-runner must claim (fast liveness ping) within 30s of reaching the
  // front or be skipped as a no-show. ~3 pings at a 10s cadence.
  claimWindowSeconds: 30,
  // Two no-shows on a circuit → temporarily blocked from re-joining it...
  maxNoShows: 2,
  // ...for 15 minutes, then it auto-lifts.
  noShowCooldownSeconds: 900,
  verifyContributions: false,
  tiersEnabled: false,
  tiers: [

  ],
  circuits: [
    {
      id: "deposit",
      label: "Deposit",
      description: "Deposit funds into Zero1develop.",
      constraints: "2,150",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/deposit.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "withdraw_1",
      label: "Withdraw 1",
      description: "Withdraw with 1 input note.",
      constraints: "17,154",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/withdraw_1.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "withdraw_2",
      label: "Withdraw 2",
      description: "Withdraw with 2 input notes.",
      constraints: "32,976",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/withdraw_2.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "withdraw_3",
      label: "Withdraw 3",
      description: "Withdraw with 3 input notes.",
      constraints: "48,798",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/withdraw_3.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "withdraw_4",
      label: "Withdraw 4",
      description: "Withdraw with 4 input notes.",
      constraints: "64,620",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/withdraw_4.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "withdraw_5",
      label: "Withdraw 5",
      description: "Withdraw with 5 input notes.",
      constraints: "80,442",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/withdraw_5.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_1x1",
      label: "Transact 1×1",
      description: "Private transfer with 1 input note and 1 output note.",
      constraints: "19,284",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_1x1.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_1x2",
      label: "Transact 1×2",
      description: "Private transfer with 1 input note and 2 output notes.",
      constraints: "21,166",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_1x2.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_1x3",
      label: "Transact 1×3",
      description: "Private transfer with 1 input note and 3 output notes.",
      constraints: "23,060",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_1x3.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_1x4",
      label: "Transact 1×4",
      description: "Private transfer with 1 input note and 4 output notes.",
      constraints: "24,966",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_1x4.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_1x5",
      label: "Transact 1×5",
      description: "Private transfer with 1 input note and 5 output notes.",
      constraints: "26,884",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_1x5.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_2x1",
      label: "Transact 2×1",
      description: "Private transfer with 2 input notes and 1 output note.",
      constraints: "35,368",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_2x1.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_2x2",
      label: "Transact 2×2",
      description: "Private transfer with 2 input notes and 2 output notes.",
      constraints: "37,256",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_2x2.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_2x3",
      label: "Transact 2×3",
      description: "Private transfer with 2 input notes and 3 output notes.",
      constraints: "39,156",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_2x3.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_2x4",
      label: "Transact 2×4",
      description: "Private transfer with 2 input notes and 4 output notes.",
      constraints: "41,068",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_2x4.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_2x5",
      label: "Transact 2×5",
      description: "Private transfer with 2 input notes and 5 output notes.",
      constraints: "42,992",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_2x5.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_3x1",
      label: "Transact 3×1",
      description: "Private transfer with 3 input notes and 1 output note.",
      constraints: "51,452",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_3x1.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_3x2",
      label: "Transact 3×2",
      description: "Private transfer with 3 input notes and 2 output notes.",
      constraints: "53,346",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_3x2.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_3x3",
      label: "Transact 3×3",
      description: "Private transfer with 3 input notes and 3 output notes.",
      constraints: "55,252",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_3x3.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_3x4",
      label: "Transact 3×4",
      description: "Private transfer with 3 input notes and 4 output notes.",
      constraints: "57,170",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_3x4.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_3x5",
      label: "Transact 3×5",
      description: "Private transfer with 3 input notes and 5 output notes.",
      constraints: "59,100",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_3x5.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_4x1",
      label: "Transact 4×1",
      description: "Private transfer with 4 input notes and 1 output note.",
      constraints: "67,536",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_4x1.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_4x2",
      label: "Transact 4×2",
      description: "Private transfer with 4 input notes and 2 output notes.",
      constraints: "69,436",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_4x2.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_4x3",
      label: "Transact 4×3",
      description: "Private transfer with 4 input notes and 3 output notes.",
      constraints: "71,348",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_4x3.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_4x4",
      label: "Transact 4×4",
      description: "Private transfer with 4 input notes and 4 output notes.",
      constraints: "73,272",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_4x4.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_4x5",
      label: "Transact 4×5",
      description: "Private transfer with 4 input notes and 5 output notes.",
      constraints: "75,208",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_4x5.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_5x1",
      label: "Transact 5×1",
      description: "Private transfer with 5 input notes and 1 output note.",
      constraints: "83,620",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_5x1.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_5x2",
      label: "Transact 5×2",
      description: "Private transfer with 5 input notes and 2 output notes.",
      constraints: "85,526",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_5x2.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_5x3",
      label: "Transact 5×3",
      description: "Private transfer with 5 input notes and 3 output notes.",
      constraints: "87,444",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_5x3.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_5x4",
      label: "Transact 5×4",
      description: "Private transfer with 5 input notes and 4 output notes.",
      constraints: "89,374",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_5x4.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
    {
      id: "transact_5x5",
      label: "Transact 5×5",
      description: "Private transfer with 5 input notes and 5 output notes.",
      constraints: "91,316",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/transact_5x5.r1cs`,
        ptauPath: PTAU_PATH,
      },
    },
  ],
  branding: {
    shortName: "PP",
    accentColor: "#95C23A",
  },
  storage: {
    manifestPath: "ceremony:v2:manifest",
    circuitStatePrefix: "ceremony:v2:circuits",
    receiptsPath: "ceremony:v2:receipts",
    participantContributionsPrefix: "ceremony:v2:contributions:participants",
    participantsIndexPath: "ceremony:v2:contributions:participants:index",
    zkeyPrefix: "zero1develop-ceremony-release-v1/zkeys",
    pendingZkeyPrefix: "zero1develop-ceremony-release-v1/contributions",
    noShowPrefix: "ceremony:v2:noshow",
    runTokenPrefix: "ceremony:v2:runtoken",
  },
  copy: defaultCopy,
};
