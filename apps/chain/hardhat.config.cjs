// Cấu hình Hardhat 2. Dự án dùng ES Modules ("type": "module") nên file cấu hình
// BẮT BUỘC là CommonJS (.cjs) - giới hạn của Hardhat 2. Test và script vẫn viết ESM.
require('@nomicfoundation/hardhat-ethers');
require('@nomicfoundation/hardhat-chai-matchers');

// Khóa riêng tài khoản test số 0 của Hardhat/Anvil (công khai trong tài liệu, ai cũng biết).
// CHỈ dùng cho chain cục bộ 31337. Tuyệt đối không gửi tiền thật vào địa chỉ này.
const ANVIL_ACCOUNT_0 = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

/** @type {import('hardhat/config').HardhatUserConfig} */
module.exports = {
  solidity: {
    version: '0.8.24',
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    // `npm test` chạy trên mạng Hardhat trong bộ nhớ (tự tạo, tự hủy) -> không cần Docker
    // `npm run deploy` chạy lên chain Anvil trong Docker (npm run chain:up ở thư mục gốc)
    localchain: {
      url: process.env.CHAIN_RPC_URL || 'http://127.0.0.1:8545',
      chainId: 31337,
      accounts: [process.env.CHAIN_PRIVATE_KEY || ANVIL_ACCOUNT_0],
    },
  },
};
