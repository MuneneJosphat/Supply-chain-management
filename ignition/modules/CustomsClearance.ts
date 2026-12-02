import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("CustomsClearanceModule", (m) => {
  const customsClearance = m.contract("CustomsClearance");
  return { customsClearance };
});