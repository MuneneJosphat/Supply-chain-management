// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

contract CustomsClearance is AccessControl {
    bytes32 public constant IMPORTER_ROLE = keccak256("IMPORTER_ROLE");
    bytes32 public constant CLEARING_AGENT_ROLE = keccak256("CLEARING_AGENT_ROLE");
    bytes32 public constant CUSTOMS_ROLE = keccak256("CUSTOMS_ROLE");
    bytes32 public constant INSPECTOR_ROLE = keccak256("INSPECTOR_ROLE");

    enum Status {
        Declared,
        DocumentsVerified,
        DutyAssessed,
        DutyPaid,
        Inspected,
        Released
    }

    struct Shipment {
        uint256 id;
        address importer;
        string description;
        Status status;
        uint256 dutyAmount;
        uint256 createdAt;
    }

    uint256 public nextId = 1;
    mapping(uint256 => Shipment) private shipments;
    mapping(uint256 => bytes32[]) private documentHashes;
    mapping(uint256 => bytes32) private documentRoots;

    event ShipmentRegistered(
        uint256 indexed id,
        address indexed importer,
        string description
    );
    event DocumentAdded(
        uint256 indexed id,
        bytes32 documentHash,
        address indexed addedBy
    );
    event DocumentRootSet(
        uint256 indexed id,
        bytes32 root,
        address indexed setBy
    );
    event StatusChanged(
        uint256 indexed id,
        Status from,
        Status to,
        address indexed by,
        uint256 time
    );

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    modifier shipmentExists(uint256 id) {
        require(shipments[id].id != 0, "Shipment not found");
        _;
    }

    function registerShipment(string calldata description)
        external
        onlyRole(IMPORTER_ROLE)
        returns (uint256)
    {
        uint256 id = nextId++;
        shipments[id] = Shipment(
            id,
            msg.sender,
            description,
            Status.Declared,
            0,
            block.timestamp
        );
        emit ShipmentRegistered(id, msg.sender, description);
        return id;
    }

    function addDocument(uint256 id, bytes32 documentHash)
        external
        shipmentExists(id)
    {
        require(
            msg.sender == shipments[id].importer ||
                hasRole(CLEARING_AGENT_ROLE, msg.sender),
            "Not allowed to add documents"
        );
        require(
            shipments[id].status == Status.Declared,
            "Documents are locked"
        );
        documentHashes[id].push(documentHash);
        emit DocumentAdded(id, documentHash, msg.sender);
    }

    function setDocumentRoot(uint256 id, bytes32 root)
        external
        shipmentExists(id)
    {
        require(
            msg.sender == shipments[id].importer ||
                hasRole(CLEARING_AGENT_ROLE, msg.sender),
            "Not allowed to add documents"
        );
        require(
            shipments[id].status == Status.Declared,
            "Documents are locked"
        );
        require(root != bytes32(0), "Empty root");
        documentRoots[id] = root;
        emit DocumentRootSet(id, root, msg.sender);
    }

    function verifyDocuments(uint256 id)
        external
        onlyRole(CUSTOMS_ROLE)
        shipmentExists(id)
    {
        require(
            documentHashes[id].length > 0 || documentRoots[id] != bytes32(0),
            "No documents submitted"
        );
        _advance(id, Status.Declared, Status.DocumentsVerified);
    }

    function assessDuty(uint256 id, uint256 amount)
        external
        onlyRole(CUSTOMS_ROLE)
        shipmentExists(id)
    {
        shipments[id].dutyAmount = amount;
        _advance(id, Status.DocumentsVerified, Status.DutyAssessed);
    }

    function payDuty(uint256 id) external payable shipmentExists(id) {
        require(msg.sender == shipments[id].importer, "Only the importer can pay");
        require(msg.value == shipments[id].dutyAmount, "Incorrect duty amount");
        _advance(id, Status.DutyAssessed, Status.DutyPaid);
    }

    function inspect(uint256 id)
        external
        onlyRole(INSPECTOR_ROLE)
        shipmentExists(id)
    {
        _advance(id, Status.DutyPaid, Status.Inspected);
    }

    function release(uint256 id)
        external
        onlyRole(CUSTOMS_ROLE)
        shipmentExists(id)
    {
        _advance(id, Status.Inspected, Status.Released);
    }

    function getShipment(uint256 id)
        external
        view
        shipmentExists(id)
        returns (Shipment memory)
    {
        return shipments[id];
    }

    function getDocuments(uint256 id)
        external
        view
        shipmentExists(id)
        returns (bytes32[] memory)
    {
        return documentHashes[id];
    }

    function getDocumentRoot(uint256 id)
        external
        view
        shipmentExists(id)
        returns (bytes32)
    {
        return documentRoots[id];
    }

    function verifyDocument(
        uint256 id,
        bytes32 documentHash,
        bytes32[] calldata proof
    ) external view shipmentExists(id) returns (bool) {
        bytes32 root = documentRoots[id];
        require(root != bytes32(0), "No document root");
        return MerkleProof.verifyCalldata(proof, root, documentHash);
    }

    function withdrawDuty(address payable to)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        (bool ok, ) = to.call{value: address(this).balance}("");
        require(ok, "Withdraw failed");
    }

    function _advance(uint256 id, Status from, Status to) internal {
        require(shipments[id].status == from, "Wrong stage for this action");
        shipments[id].status = to;
        emit StatusChanged(id, from, to, msg.sender, block.timestamp);
    }
}