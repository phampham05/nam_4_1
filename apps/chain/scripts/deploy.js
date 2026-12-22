// Deploy InvoiceRegistry lên chain Anvil trong Docker: `npm run chain:deploy` (ở thư mục gốc)
// - Chain lưu bền (volume Docker) nên CHỈ deploy 1 lần. Chạy lại sẽ dùng lại contract cũ,
//   tránh tạo contract mới làm "mất" các hóa đơn đã ghi trên contract cũ.
// - Muốn deploy contract mới thật sự: FORCE_DEPLOY=1 npm run chain:deploy
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import hre from 'hardhat';

const { ethers, network } = hre;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'deployments');
const file = path.join(dir, `${network.name}.json`);

async function main() {
  const { chainId } = await ethers.provider.getNetwork();

  if (fs.existsSync(file) && process.env.FORCE_DEPLOY !== '1') {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const code = await ethers.provider.getCode(saved.address);
    if (code !== '0x') {
      console.log(`Contract đã có sẵn tại ${saved.address} (deploy lúc ${saved.deployedAt}), không deploy lại.`);
      printEnv(saved.address, chainId);
      return;
    }
    console.log('File deployments có địa chỉ cũ nhưng chain không còn contract đó (chain đã bị xóa) -> deploy mới.');
  }

  const [deployer] = await ethers.getSigners();
  const registry = await ethers.deployContract('InvoiceRegistry');
  await registry.waitForDeployment();
  const address = await registry.getAddress();
  const receipt = await registry.deploymentTransaction().wait();

  fs.mkdirSync(dir, { recursive: true });
  const info = { address, chainId: Number(chainId), owner: deployer.address, blockNumber: receipt.blockNumber, deployedAt: new Date().toISOString() };
  fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`);

  console.log(`Đã deploy InvoiceRegistry tại ${address} (block ${receipt.blockNumber}), chủ sở hữu ${deployer.address}`);
  printEnv(address, chainId);
}

function printEnv(address, chainId) {
  console.log('\nChép dòng sau vào apps/api/.env:');
  console.log(`INVOICE_CONTRACT_ADDRESS=${address}`);
  if (chainId !== 31337n) console.warn(`Cảnh báo: chainId = ${chainId}, không phải chain cục bộ 31337.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
