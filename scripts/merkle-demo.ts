import { network } from "hardhat";

const { ethers } = await network.connect();

function hashPair(a: string, b: string): string {
  return BigInt(a) < BigInt(b)
    ? ethers.keccak256(ethers.concat([a, b]))
    : ethers.keccak256(ethers.concat([b, a]));
}

function buildTree(leaves: string[]): string[][] {
  let level: string[] = [...leaves];
  const levels: string[][] = [level];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        next.push(hashPair(level[i], level[i + 1]));
      } else {
        next.push(level[i]);
      }
    }
    levels.push(next);
    level = next;
  }
  return levels;
}

function getProof(levels: string[][], index: number): string[] {
  const proof: string[] = [];
  let idx = index;
  for (let l = 0; l < levels.length - 1; l++) {
    const sibling = idx % 2 === 0 ? idx + 1 : idx - 1;
    if (sibling < levels[l].length) proof.push(levels[l][sibling]);
    idx = Math.floor(idx / 2);
  }
  return proof;
}

const short = (h: string) => h.slice(0, 8) + "..." + h.slice(-4);
const hashFile = (name: string) => ethers.keccak256(ethers.toUtf8Bytes(name));

const documents = [
  "bill-of-lading.pdf",
  "commercial-invoice.pdf",
  "certificate-of-origin.pdf",
  "packing-list.pdf",
];

console.log("\n1. Hash each document (its fingerprint)");
const leaves = documents.map(hashFile);
documents.forEach((d, i) =>
  console.log("   " + "ABCD"[i] + "  " + d + "  ->  " + short(leaves[i]))
);

console.log("\n2. Build the Merkle tree by hashing the fingerprints in pairs");
const levels = buildTree(leaves);
const root = levels[levels.length - 1][0];
console.log("   Level 0 (documents): " + levels[0].map(short).join("  "));
console.log(
  "   Level 1 (pairs):     AB " + short(levels[1][0]) + "   CD " + short(levels[1][1])
);
console.log("   Level 2 (root):      " + short(root));

console.log("\n3. Store only the root on the blockchain");
const [, importer] = await ethers.getSigners();
const c: any = await ethers.deployContract("CustomsClearance");
await c.grantRole(await c.IMPORTER_ROLE(), importer.address);
await c.connect(importer).registerShipment("Container of tea machinery");
await c.connect(importer).setDocumentRoot(1n, root);
console.log("   Root stored on chain: " + short(await c.getDocumentRoot(1n)));
console.log("   One 32 byte value now stands for all " + documents.length + " documents");

console.log("\n4. Prove that C (certificate-of-origin.pdf) belongs to the shipment");
const proof = getProof(levels, 2);
console.log("   The proof has " + proof.length + " hashes: " + proof.map(short).join("  "));
console.log("   Contract answer: " + (await c.verifyDocument(1n, leaves[2], proof)));

console.log("\n5. Someone edits the certificate and reuses the same proof");
const forged = hashFile("certificate-of-origin-EDITED.pdf");
console.log("   Edited document fingerprint: " + short(forged));
console.log("   Contract answer: " + (await c.verifyDocument(1n, forged, proof)));

console.log("\n6. The root itself changes when any document changes");
const editedLeaves = [...leaves];
editedLeaves[2] = forged;
const editedLevels = buildTree(editedLeaves);
console.log("   Original root:                  " + short(root));
console.log("   Root with the edited document:  " + short(editedLevels[editedLevels.length - 1][0]));

console.log("\nDone: one small root protects the whole set of documents.\n");