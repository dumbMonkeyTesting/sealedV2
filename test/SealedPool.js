const { expect } = require("chai");
const { ethers } = require("hardhat");

const FEE = "0x630003591c5A336D5b0c3c08affac7a37b4f1637";
const HYPE_PER_USD = ethers.parseEther("1") / 64n;
const RESERVE = ethers.parseEther("0.0002");

async function deploy() {
  const Pool = await ethers.getContractFactory("SealedPool");
  const pool = await Pool.deploy(FEE, HYPE_PER_USD, RESERVE);
  return pool;
}

function claimSignature(key, chainId, pool, recipient) {
  const note = new ethers.Wallet(key);
  const payload = ethers.AbiCoder.defaultAbiCoder().encode(
    ["uint256", "address", "address", "address"],
    [chainId, pool, note.address, recipient],
  );
  return note.signMessage(ethers.getBytes(ethers.keccak256(payload)));
}

describe("SealedPool", function () {
  it("takes $1 plus the claim reserve and pays the rest to the saved key", async function () {
    const [sender, y, relayer] = await ethers.getSigners();
    const pool = await deploy();
    const key = ethers.Wallet.createRandom();
    const payout = ethers.parseEther("0.5");
    const fee = (HYPE_PER_USD * ethers.parseEther("1")) / ethers.parseEther("1");
    const total = payout + fee + RESERVE;
    const before = await ethers.provider.getBalance(FEE);

    await expect(pool.connect(sender).deposit(key.address, { value: total }))
      .to.emit(pool, "Deposited")
      .withArgs(key.address, sender.address, payout, fee);

    expect(await ethers.provider.getBalance(FEE)).to.equal(before + fee);
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const signature = await claimSignature(key.privateKey, chainId, await pool.getAddress(), y.address);
    const yBefore = await ethers.provider.getBalance(y.address);
    const relayerBefore = await ethers.provider.getBalance(relayer.address);
    const claim = await pool.connect(relayer).claim(key.address, y.address, signature);
    await expect(claim).to.emit(pool, "Claimed").withArgs(key.address, y.address, payout);
    const receipt = await claim.wait();
    const gas = receipt.gasUsed * receipt.gasPrice;

    expect(await ethers.provider.getBalance(y.address)).to.equal(yBefore + payout);
    expect(await ethers.provider.getBalance(relayer.address)).to.equal(relayerBefore + RESERVE - gas);
    expect(await ethers.provider.getBalance(await pool.getAddress())).to.equal(0n);
  });

  it("rejects a second claim, a different key, and a swapped recipient", async function () {
    const [sender, y, other] = await ethers.getSigners();
    const pool = await deploy();
    const key = ethers.Wallet.createRandom();
    const stranger = ethers.Wallet.createRandom();
    const payout = ethers.parseEther("0.2");
    const fee = HYPE_PER_USD;
    await pool.connect(sender).deposit(key.address, { value: payout + fee + RESERVE });
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const poolAddress = await pool.getAddress();
    const signature = await claimSignature(key.privateKey, chainId, poolAddress, y.address);
    await pool.claim(key.address, y.address, signature);
    await expect(pool.claim(key.address, y.address, signature)).to.be.revertedWithCustomError(pool, "AlreadyClaimed");

    const fresh = ethers.Wallet.createRandom();
    await pool.connect(sender).deposit(fresh.address, { value: payout + fee + RESERVE });
    const wrongKey = await claimSignature(stranger.privateKey, chainId, poolAddress, other.address);
    await expect(pool.claim(fresh.address, other.address, wrongKey)).to.be.revertedWithCustomError(pool, "BadSignature");
    const redirected = await claimSignature(fresh.privateKey, chainId, poolAddress, y.address);
    await expect(pool.claim(fresh.address, other.address, redirected)).to.be.revertedWithCustomError(pool, "BadSignature");
  });

  it("lets the owner switch the fee to a percent or a fixed HYPE amount", async function () {
    const [sender, y] = await ethers.getSigners();
    const pool = await deploy();
    await expect(pool.connect(sender).setFeeMode(1)).to.be.revertedWithCustomError(pool, "NotOwner");

    const owner = await ethers.getImpersonatedSigner(FEE);
    await sender.sendTransaction({ to: FEE, value: ethers.parseEther("1") });
    await pool.connect(owner).setFeeBps(1000);
    await pool.connect(owner).setFeeMode(1);
    const payout = ethers.parseEther("1");
    const fee = ethers.parseEther("0.1");
    const key = ethers.Wallet.createRandom();
    await pool.connect(sender).deposit(key.address, { value: payout + fee + RESERVE });
    expect((await pool.notes(key.address)).payout).to.equal(payout);

    await pool.connect(owner).setFlatHypeFee(ethers.parseEther("0.02"));
    await pool.connect(owner).setFeeMode(2);
    const [quoted] = await pool.quote(payout);
    expect(quoted).to.equal(ethers.parseEther("0.02"));
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const signature = await claimSignature(key.privateKey, chainId, await pool.getAddress(), y.address);
    await pool.claim(key.address, y.address, signature);
    expect((await pool.notes(key.address)).claimed).to.equal(true);
  });
});
