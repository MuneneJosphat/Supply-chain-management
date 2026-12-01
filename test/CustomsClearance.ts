import assert from "node:assert/strict";
import { network } from "hardhat";

const { ethers } = await network.connect();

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

describe("CustomsClearance", () => {
  let c: any;
  let admin: any, importer: any, agent: any, customs: any, inspector: any, stranger: any;
  const docHash = ethers.keccak256(ethers.toUtf8Bytes("bill-of-lading.pdf"));

  beforeEach(async () => {
    [admin, importer, agent, customs, inspector, stranger] = await ethers.getSigners();
    c = await ethers.deployContract("CustomsClearance");
    await c.grantRole(await c.IMPORTER_ROLE(), importer.address);
    await c.grantRole(await c.CLEARING_AGENT_ROLE(), agent.address);
    await c.grantRole(await c.CUSTOMS_ROLE(), customs.address);
    await c.grantRole(await c.INSPECTOR_ROLE(), inspector.address);
  });

  async function registerWithDocument() {
    await c.connect(importer).registerShipment("Container of tea machinery");
    await c.connect(importer).addDocument(1n, docHash);
  }

  it("moves a shipment from Declared to Released", async () => {
    await registerWithDocument();
    await c.connect(customs).verifyDocuments(1n);
    await c.connect(customs).assessDuty(1n, 1000n);
    await c.connect(importer).payDuty(1n, { value: 1000n });
    await c.connect(inspector).inspect(1n);
    await c.connect(customs).release(1n);

    const s = await c.getShipment(1n);
    assert.equal(Number(s.status), 5);
    assert.equal(s.importer, importer.address);
    const docs = await c.getDocuments(1n);
    assert.equal(docs.length, 1);
    assert.equal(docs[0], docHash);
  });

  it("blocks an account without the importer role from registering", async () => {
    await expectRevert(c.connect(stranger).registerShipment("Illegal shipment"));
  });

  it("blocks the importer from doing customs actions", async () => {
    await registerWithDocument();
    await expectRevert(c.connect(importer).verifyDocuments(1n));
  });

  it("blocks an account without the inspector role from inspecting", async () => {
    await expectRevert(c.connect(stranger).inspect(1n));
  });

  it("rejects verification when no document was submitted", async () => {
    await c.connect(importer).registerShipment("Empty declaration");
    await expectRevert(c.connect(customs).verifyDocuments(1n), "No documents submitted");
  });

  it("rejects stages done out of order", async () => {
    await registerWithDocument();
    await expectRevert(c.connect(customs).assessDuty(1n, 1000n), "Wrong stage for this action");
    await expectRevert(c.connect(inspector).inspect(1n), "Wrong stage for this action");
    await expectRevert(c.connect(customs).release(1n), "Wrong stage for this action");
  });

  it("rejects the wrong duty amount", async () => {
    await registerWithDocument();
    await c.connect(customs).verifyDocuments(1n);
    await c.connect(customs).assessDuty(1n, 1000n);
    await expectRevert(
      c.connect(importer).payDuty(1n, { value: 500n }),
      "Incorrect duty amount"
    );
  });

  it("only lets the shipment importer pay", async () => {
    await registerWithDocument();
    await c.connect(customs).verifyDocuments(1n);
    await c.connect(customs).assessDuty(1n, 1000n);
    await expectRevert(
      c.connect(stranger).payDuty(1n, { value: 1000n }),
      "Only the importer can pay"
    );
  });

  it("locks documents after verification", async () => {
    await registerWithDocument();
    await c.connect(customs).verifyDocuments(1n);
    await expectRevert(c.connect(importer).addDocument(1n, docHash), "Documents are locked");
  });

  it("rejects unknown shipments", async () => {
    await expectRevert(c.getShipment(99n), "Shipment not found");
  });
});