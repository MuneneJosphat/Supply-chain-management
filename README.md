# Wazito: Blockchain Customs Clearance Tracker

BCT 2403 Distributed Ledger and Blockchain, JKUAT, Sep to Dec 2026.
Group Wazito. Use case: Supply Chain (Trade facilitation and customs management).
Members: Munene Josphat, Cynthia Vaati, Kelvin Abidha.

## What this project does

A smart contract that tracks an import or export declaration through customs clearance. Each stage can only be completed by the correct role, and every change is recorded on the blockchain with a timestamp and the wallet address that made it. Importer, clearing agent, customs, and inspectors share one tamper proof record instead of separate paper trails.

Documents such as the bill of lading, invoice, and certificate of origin are not stored on chain. Only their hash is stored, and the file stays off chain. Anyone can later hash the file again and compare it with the recorded hash to prove it was not changed.

## Live deployment

- Network: Sepolia testnet (chain ID 11155111)
- Contract address: 0x3F7cbBa4754236B4751f134bA8eFAc30F5Aa4fb5
- Explorer: https://sepolia.etherscan.io/address/0x3F7cbBa4754236B4751f134bA8eFAc30F5Aa4fb5
- ABI: shared/CustomsClearance.abi.json
- Address file: shared/sepolia-address.json

## Roles

| Role | Who | What they can do |
| --- | --- | --- |
| DEFAULT_ADMIN_ROLE | Deployer | Grant roles, withdraw collected duty |
| IMPORTER_ROLE | Importer or exporter | Register shipments, add documents, pay duty |
| CLEARING_AGENT_ROLE | Clearing agent | Add documents to a shipment |
| CUSTOMS_ROLE | Customs officer | Verify documents, assess duty, release shipment |
| INSPECTOR_ROLE | Inspection body | Inspect shipment after duty is paid |

Roles are granted by the admin with grantRole(roleHash, address). Read each role hash from the public getters IMPORTER_ROLE(), CLEARING_AGENT_ROLE(), CUSTOMS_ROLE(), and INSPECTOR_ROLE().

## Shipment stages

| Value | Stage | Moved forward by |
| --- | --- | --- |
| 0 | Declared | Importer (registerShipment) |
| 1 | DocumentsVerified | Customs (verifyDocuments) |
| 2 | DutyAssessed | Customs (assessDuty) |
| 3 | DutyPaid | Importer (payDuty) |
| 4 | Inspected | Inspector (inspect) |
| 5 | Released | Customs (release) |

Stages must happen in this order. A call at the wrong stage reverts with "Wrong stage for this action".

## Functions

| Function | Caller | Purpose |
| --- | --- | --- |
| registerShipment(string description) | Importer | Creates a shipment and returns its id |
| addDocument(uint256 id, bytes32 documentHash) | Importer of that shipment or clearing agent | Records a document hash, only while stage is Declared |
| verifyDocuments(uint256 id) | Customs | Requires at least one document |
| assessDuty(uint256 id, uint256 amount) | Customs | Sets the duty amount in wei |
| payDuty(uint256 id) payable | Importer of that shipment | Must send exactly the assessed amount |
| inspect(uint256 id) | Inspector | Marks the shipment inspected |
| release(uint256 id) | Customs | Final clearance |
| getShipment(uint256 id) | Anyone | Returns id, importer, description, status, dutyAmount, createdAt |
| getDocuments(uint256 id) | Anyone | Returns the list of document hashes |
| withdrawDuty(address to) | Admin | Sends collected duty to an address |

## Events

- ShipmentRegistered(id, importer, description)
- DocumentAdded(id, documentHash, addedBy)
- StatusChanged(id, from, to, by, time)

The front end can build the shipment timeline by reading StatusChanged events for a shipment id.

## Using the contract from the front end

```ts
import { ethers } from "ethers";
import abi from "./shared/CustomsClearance.abi.json";

const address = "0x3F7cbBa4754236B4751f134bA8eFAc30F5Aa4fb5";
const provider = new ethers.BrowserProvider(window.ethereum);
const signer = await provider.getSigner();
const contract = new ethers.Contract(address, abi, signer);

const shipment = await contract.getShipment(1n);
```

Users connect with MetaMask on the Sepolia network. Each action is sent from the wallet that holds the matching role.

## Run the project locally

Requirements: Node.js 22 or higher.

```shell
npm install
npx hardhat build
npx hardhat test
```

The tests cover the full clearance flow, role restrictions, wrong order, wrong duty amount, and locked documents.

## Deploy to Sepolia

Secrets are stored in the Hardhat keystore and are never committed.

```shell
npx hardhat keystore set SEPOLIA_RPC_URL
npx hardhat keystore set SEPOLIA_PRIVATE_KEY
npx hardhat ignition deploy ignition/modules/CustomsClearance.ts --network sepolia
```

The private key must start with 0x.

## Project structure

- contracts/CustomsClearance.sol: the smart contract
- test/CustomsClearance.ts: Hardhat tests
- ignition/modules/CustomsClearance.ts: deployment module
- shared/: ABI and deployed address for the front end
- docs/: report, diagrams, and slides

## Limitations

- Duty is paid in Sepolia test ETH. A real system would integrate with an actual payment channel.
- The chain is public. A production customs system would likely use a permissioned network such as Hyperledger Fabric so that commercial data stays private.
- Shipment descriptions are public on chain, so they should not contain sensitive information.
- Legal acceptance of on chain records depends on national regulation.