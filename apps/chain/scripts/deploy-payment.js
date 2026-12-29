// Deploy OrderPayment (thanh toán ETH qua MetaMask, Giai đoạn 7C) lên chain Anvil: `npm run chain:deploy:payment`
// - Ví deploy = chủ shop (owner). Ví ký báo giá mặc định cũng là ví này (= CHAIN_PRIVATE_KEY của API);
//   muốn dùng ví khác: QUOTE_SIGNER=0x... npm run chain:deploy:payment
// - Chain lưu bền nên CHỈ deploy 1 lần; chạy lại sẽ dùng lại contract cũ. Deploy mới: FORCE_DEPLOY=1
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import hre from 'hardhat';

const { ethers, network } = hre;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'deployments');
const file = path.join(dir, `${network.name}-payment.json`);

async function main() {
  const { chainId } = await ethers.provider.getNetwork();

  if (fs.existsSync(file) && process.env.FORCE_DEPLOY !== '1') {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if ((await ethers.provider.getCode(saved.address)) !== '0x') {
      console.log(`OrderPayment đã có sẵn tại ${saved.address} (deploy lúc ${saved.deployedAt}), không deploy lại.`);
      printEnv(saved, chainId);
      return;
    }
    console.log('File deployments có địa chỉ cũ nhưng chain không còn contract đó (chain đã bị xóa) -> deploy mới.');
  }

  const [deployer] = await ethers.getSigners();
  const signer = process.env.QUOTE_SIGNER || deployer.address;
  if (!ethers.isAddress(signer)) throw new Error(`QUOTE_SIGNER không phải địa chỉ ví hợp lệ: ${signer}`);

  const contract = await ethers.deployContract('OrderPayment', [signer]);
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  const receipt = await contract.deploymentTransaction().wait();

  fs.mkdirSync(dir, { recursive: true });
  const info = {
    address,
    chainId: Number(chainId),
    owner: deployer.address,
    quoteSigner: signer,
    blockNumber: receipt.blockNumber,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`);
  console.log(`Đã deploy OrderPayment tại ${address} (block ${receipt.blockNumber})`);
  console.log(`  chủ shop: ${deployer.address}\n  ví ký báo giá: ${signer}`);
  printEnv(info, chainId);
}

function printEnv(info, chainId) {
  console.log('\nChép dòng sau vào apps/api/.env (dùng ở Giai đoạn 7D):');
  console.log(`PAYMENT_CONTRACT_ADDRESS=${info.address}`);
  if (chainId !== 31337n) console.warn(`Cảnh báo: chainId = ${chainId}, không phải chain cục bộ 31337.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
