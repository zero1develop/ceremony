import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import {
  contribute,
  generateInitialZkey,
  verify,
  verifyChainForCircuit,
} from "@wonderland/cabure-crypto";

import { parseMpcParams } from "@/lib/mpc-params";

async function main(): Promise<void> {
  const root = process.cwd();
  const r1cs = await readFile(path.join(root, "circuits", "deposit.r1cs"));
  const ptau = await readFile(
    path.join(root, "circuits", "bls12381_powers_17.ptau"),
  );

  console.log("Generating BLS12-381 genesis zkey...");
  const genesis = await generateInitialZkey(ptau, r1cs);
  if (!(await verify(r1cs, ptau, genesis))) {
    throw new Error("Generated genesis zkey failed verification");
  }
  const initial = await parseMpcParams(genesis, { maxContributions: 0 });
  if (initial.contributions.length !== 0) {
    throw new Error("Genesis unexpectedly contains contributions");
  }
  console.log(`Genesis parsed; csHash=${initial.csHash}`);

  console.log("Applying a simulated contribution...");
  const contribution = await contribute(
    genesis,
    randomBytes(64),
    "BLS12-381 parser self-test",
  );
  const parsed = await parseMpcParams(contribution.zkey, {
    maxContributions: 1,
  });
  if (parsed.csHash !== initial.csHash) {
    throw new Error("Circuit identity changed after contribution");
  }
  if (parsed.contributions.length !== 1) {
    throw new Error("Expected exactly one contribution");
  }
  const parsedHash = parsed.contributions[0].hash();
  if (parsedHash !== contribution.contributionHash) {
    throw new Error(
      `Contribution hash mismatch: parsed=${parsedHash}, snarkjs=${contribution.contributionHash}`,
    );
  }
  if (!(await verifyChainForCircuit(r1cs, ptau, genesis, contribution.zkey))) {
    throw new Error("Simulated contribution chain failed verification");
  }

  console.log("BLS12-381 MPC parser self-test passed.");
  console.log(`Contribution hash: ${parsedHash}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
