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
const PTAU_PATH = `${CIRCUITS_DIR}/bls12381_powers_17.ptau`;

export const ceremonyConfig: CeremonyConfig = {
  name: "ceremony-release-BLS12-381",
  slug: "ceremony-release-BLS12-381",
  description:
    "Contribute your randomness to strengthen the ceremony and improve system security.",
  targetContributions: 500,
  startDate: "2026-12-12T00:00:00Z",
  endDate: "2027-01-01T00:00:00Z",
  provenance: {
    circuitRepository: "https://github.com/zero1develop/circuits",
    circuitCommit: "2cb6c616e7bc8e027925922325df14d1863a9304",
    circuitTag: "ceremony-release-BLS12-381",
    curve: "BLS12-381",
    ptauFile: "bls12381_powers_17.ptau",
    ptauSha256:
      "3612a8af7a073d97c4665b08ec783da547edb8578128ca6efc42de288b2616f6",
    // First Ethereum beacon slot after the committed 2027-01-01 12:00:00 UTC
    // target. Its exact slot boundary is 2027-01-01 12:00:11 UTC.
    beaconTime: "2027-01-01T12:00:00Z",
    beaconSlot: 15998399,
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
      constraints: "2,467",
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
      constraints: "21,060",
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
      constraints: "41,195",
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
      constraints: "61,330",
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
      constraints: "81,465",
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
      constraints: "101,600",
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
      constraints: "23,143",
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
      constraints: "25,104",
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
      constraints: "27,073",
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
      constraints: "29,050",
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
      constraints: "31,035",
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
      constraints: "43,412",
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
      constraints: "45,378",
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
      constraints: "47,352",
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
      constraints: "49,334",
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
      constraints: "51,324",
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
      constraints: "63,680",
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
      constraints: "65,650",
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
      constraints: "67,628",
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
      constraints: "69,614",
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
      constraints: "71,608",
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
      constraints: "83,948",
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
      constraints: "85,922",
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
      constraints: "87,904",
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
      constraints: "89,894",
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
      constraints: "91,892",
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
      constraints: "104,216",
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
      constraints: "106,194",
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
      constraints: "108,180",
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
      constraints: "110,174",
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
      constraints: "112,176",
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
    manifestPath: "ceremony:v3:manifest",
    circuitStatePrefix: "ceremony:v3:circuits",
    receiptsPath: "ceremony:v3:receipts",
    participantContributionsPrefix: "ceremony:v3:contributions:participants",
    participantsIndexPath: "ceremony:v3:contributions:participants:index",
    zkeyPrefix: "ceremony-release-BLS12-381/zkeys",
    pendingZkeyPrefix: "ceremony-release-BLS12-381/contributions",
    noShowPrefix: "ceremony:v3:noshow",
    runTokenPrefix: "ceremony:v3:runtoken",
  },
  copy: defaultCopy,
};
