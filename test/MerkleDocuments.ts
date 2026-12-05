import assert from "node:assert/strict";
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

async function expectRevert(promise: Promise<unknown>, text?: string) {
  try {
    await promise;
  } catch (e: any) {
    if (text) {
      assert.ok(
        String(e?.message ?? e).includes(text),
        `Wrong revert reason: ${e?.message}`
      );
    }
    return;
  }
  assert.fail("Expected the transaction to revert");
}

const [admin, importer, agent, customs, inspector, stranger] = await ethers.getSigners();

const names = [
  "bill-of-lading.pdf",
  "commercial-invoice.pdf",
  "certificate-of-origin.pdf",
  "packing-list.pdf",
  "import-permit.pdf",
];
const leaves = names.map((n) => ethers.keccak256(ethers.toUtf8Bytes(n)));
const levels = buildTree(leaves);
const root = levels[levels.length - 1][0];

async function setup() {
  const c: any = await ethers.deployContract("CustomsClearance");
  await c.grantRole(await c.IMPORTER_ROLE(), importer.address);
  await c.grantRole(await c.CLEARING_AGENT_ROLE(), agent.address);
  await c.grantRole(await c.CUSTOMS_ROLE(), customs.address);
  await c.connect(importer).registerShipment("Container of tea machinery");
  return c;
}

describe("CustomsClearance document Merkle tree", () => {
  let c: any;

  beforeEach(async () => {
    c = await setup();
  });

  it("proves every document in a tree of five with its own proof", async () => {
    await c.connect(importer).setDocumentRoot(1n, root);
    assert.equal(await c.getDocumentRoot(1n), root);
    for (let i = 0; i < leaves.length; i++) {
      const ok = await c.verifyDocument(1n, leaves[i], getProof(levels, i));
      assert.equal(ok, true, "document " + i + " should verify");
    }
  });

  it("rejects a document that was not in the tree", async () => {
    await c.connect(importer).setDocumentRoot(1n, root);
    const forged = ethers.keccak256(ethers.toUtf8Bytes("forged-invoice.pdf"));
    assert.equal(await c.verifyDocument(1n, forged, getProof(levels, 0)), false);
  });

  it("rejects a proof taken from the wrong position", async () => {
    await c.connect(importer).setDocumentRoot(1n, root);
    assert.equal(await c.verifyDocument(1n, leaves[0], getProof(levels, 1)), false);
  });

  it("lets only the importer or a clearing agent set the root", async () => {
    await expectRevert(c.connect(stranger).setDocumentRoot(1n, root), "Not allowed to add documents");
    await expectRevert(c.connect(customs).setDocumentRoot(1n, root), "Not allowed to add documents");
    await c.connect(agent).setDocumentRoot(1n, root);
    assert.equal(await c.getDocumentRoot(1n), root);
  });

  it("locks the root after customs verifies the documents", async () => {
    await c.connect(importer).setDocumentRoot(1n, root);
    await c.connect(customs).verifyDocuments(1n);
    await expectRevert(c.connect(importer).setDocumentRoot(1n, root), "Documents are locked");
  });

  it("handles a missing or empty root", async () => {
    await expectRevert(c.verifyDocument(1n, leaves[0], []), "No document root");
    await expectRevert(c.connect(importer).setDocumentRoot(1n, ethers.ZeroHash), "Empty root");
  });

  it("verifies trees of one to nine documents", async () => {
    for (let n = 1; n <= 9; n++) {
      const k: any = await setup();
      const ls = Array.from({ length: n }, (_, i) =>
        ethers.keccak256(ethers.toUtf8Bytes("doc" + i))
      );
      const lv = buildTree(ls);
      await k.connect(importer).setDocumentRoot(1n, lv[lv.length - 1][0]);
      for (let i = 0; i < n; i++) {
        const ok = await k.verifyDocument(1n, ls[i], getProof(lv, i));
        assert.equal(ok, true, "n=" + n + " i=" + i);
      }
    }
  });
});