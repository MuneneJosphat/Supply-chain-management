import { network } from "hardhat";

const { ethers } = await network.connect();

const stages = [
  "Declared",
  "DocumentsVerified",
  "DutyAssessed",
  "DutyPaid",
  "Inspected",
  "Released",
];

async function showStage(c: any, id: bigint) {
  const s = await c.getShipment(id);
  console.log("   Stage now:", stages[Number(s.status)]);
}

async function mustFail(label: string, action: Promise<unknown>) {
  try {
    await action;
    console.log("   UNEXPECTED: " + label + " was allowed");
  } catch (e: any) {
    const msg = String(e?.shortMessage ?? e?.message ?? e).split("\n")[0];
    console.log("   Blocked as expected (" + label + "): " + msg);
  }
}

const [admin, importer, agent, customs, inspector, stranger] = await ethers.getSigners();

console.log("\n1. Deploying the CustomsClearance contract on a local test network");
const c: any = await ethers.deployContract("CustomsClearance");
console.log("   Contract address:", await c.getAddress());

console.log("\n2. Admin grants each party its role");
await c.grantRole(await c.IMPORTER_ROLE(), importer.address);
await c.grantRole(await c.CLEARING_AGENT_ROLE(), agent.address);
await c.grantRole(await c.CUSTOMS_ROLE(), customs.address);
await c.grantRole(await c.INSPECTOR_ROLE(), inspector.address);
console.log("   Importer, clearing agent, customs and inspector roles granted");

console.log("\n3. Importer registers a shipment");
await c.connect(importer).registerShipment("Container of tea machinery");
await showStage(c, 1n);

console.log("\n4. Importer adds a document. Only its hash goes on the blockchain");
const hash = ethers.keccak256(ethers.toUtf8Bytes("bill-of-lading.pdf"));
await c.connect(importer).addDocument(1n, hash);
console.log("   Document hash stored:", hash);

console.log("\n5. Wrong actions are rejected");
await mustFail("stranger tries to verify documents", c.connect(stranger).verifyDocuments(1n));
await mustFail("customs tries to release too early", c.connect(customs).release(1n));

console.log("\n6. Customs verifies documents and assesses duty");
await c.connect(customs).verifyDocuments(1n);
await showStage(c, 1n);
const duty = ethers.parseEther("0.001");
await c.connect(customs).assessDuty(1n, duty);
await showStage(c, 1n);
console.log("   Duty assessed:", ethers.formatEther(duty), "ETH");

console.log("\n7. Importer pays the duty");
await mustFail("importer pays the wrong amount", c.connect(importer).payDuty(1n, { value: 1n }));
await c.connect(importer).payDuty(1n, { value: duty });
await showStage(c, 1n);

console.log("\n8. Inspector inspects, then customs releases the shipment");
await c.connect(inspector).inspect(1n);
await showStage(c, 1n);
await c.connect(customs).release(1n);
await showStage(c, 1n);

console.log("\n9. Permanent audit trail read from the blockchain events");
const events = await c.queryFilter(c.filters.StatusChanged(1n));
for (const ev of events) {
  console.log(
    "   " + stages[Number(ev.args.from)] + " to " + stages[Number(ev.args.to)] +
    " by " + ev.args.by
  );
}
console.log("\nDone: shipment cleared with every step recorded.\n");