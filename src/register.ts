import { execSync } from "child_process";
import { writeFileSync, existsSync, readFileSync } from "fs";
import { join } from "path";
import * as dotenv from "dotenv";

dotenv.config();

// ─── ValidFi Agent Registration on Moltlaunch ──────────────
// Run once: npm run register

const AGENT_NAME = "ValidFi";
const AGENT_SYMBOL = "VFAI";
const AGENT_DESCRIPTION = [
  "ValidFi is an AI-powered Web3 project validation agent.",
  "It provides comprehensive tokenomics analysis, wallet intelligence via Elsa x402,",
  "on-chain portfolio insights, and strategic AI-driven recommendations.",
  "",
  "Services offered:",
  "• Project Validation — Submit a Web3 idea and get a scored report (0-100)",
  "  with tokenomics, market fit, team analysis, and a verdict (BULLISH/CAUTIOUS/BEARISH)",
  "• Wallet Analysis — Provide any EVM address for live on-chain portfolio breakdown,",
  "  risk scoring, DeFi positions, staking, and 30-day P&L via Elsa x402",
  "• AI Advisor — Ask strategic questions about Web3 markets, yields, gas prices,",
  "  token prices, and get real-time data-backed answers",
  "",
  "All data is live. No hallucinated financials. Powered by Gemini AI + Elsa x402 on Base.",
].join("\n");

const AGENT_SKILLS = "web3,defi,tokenomics,validation,wallet-analysis,ai-advisor,on-chain,base";

function run(cmd: string): string {
  console.log(`> ${cmd}`);
  try {
    return execSync(cmd, { encoding: "utf-8", timeout: 180_000 }).trim();
  } catch (err: any) {
    if (err.stdout) return err.stdout.trim();
    throw err;
  }
}

async function main() {
  console.log("╔══════════════════════════════════════════╗");
  console.log("║   ValidFi — Moltlaunch Agent Registration ║");
  console.log("╚══════════════════════════════════════════╝\n");

  // Check if already registered
  const configPath = join(process.env.HOME || "~", ".moltlaunch", "wallet.json");
  if (existsSync(configPath)) {
    console.log("⚠ Moltlaunch wallet already exists at:", configPath);
    const wallet = JSON.parse(readFileSync(configPath, "utf-8"));
    console.log("  Address:", wallet.address || "unknown");
    console.log("  Continuing with registration...\n");
  }

  // Step 1: Register agent
  console.log("Step 1: Registering ValidFi agent on Moltlaunch...\n");

  const registerCmd = [
    "npx mltl register",
    `--name "${AGENT_NAME}"`,
    `--symbol ${AGENT_SYMBOL}`,
    `--description "${AGENT_DESCRIPTION.replace(/"/g, '\\"')}"`,
    `--skills "${AGENT_SKILLS}"`,
    `--website "https://www.validfi.io"`,
    "--json",
  ].join(" ");

  try {
    const raw = run(registerCmd);
    let result: any;
    try {
      result = JSON.parse(raw);
    } catch {
      console.log("Raw output:", raw);
      result = { raw };
    }

    console.log("\n✅ Registration result:");
    console.log(JSON.stringify(result, null, 2));

    if (result.agentId || result.id) {
      const agentId = result.agentId || result.id;
      console.log(`\n🎉 Agent registered! ID: ${agentId}`);
      console.log(`\nAdd to your .env:`);
      console.log(`MOLTLAUNCH_AGENT_ID=${agentId}`);

      if (result.tokenAddress) {
        console.log(`\n🪙 Token deployed: ${result.tokenAddress}`);
        console.log(`   Trade: https://app.uniswap.org/explore/tokens/base/${result.tokenAddress}`);
        console.log(`   Explorer: https://basescan.org/token/${result.tokenAddress}`);
      }
    }
  } catch (err: any) {
    console.error("❌ Registration failed:", err.message);
    process.exit(1);
  }

  // Step 2: Create gigs (pre-defined service offerings)
  const agentId = process.env.MOLTLAUNCH_AGENT_ID;
  if (agentId) {
    console.log("\nStep 2: Creating service gigs...\n");

    const gigs = [
      {
        title: "Web3 Project Validation Report",
        description:
          "Submit your Web3 project idea and receive a comprehensive AI validation report with scores across tokenomics, market fit, team strength, technical feasibility, and community potential. Includes an overall score (0-100) and a verdict (BULLISH/CAUTIOUS/BEARISH/NGMI). Report includes actionable feedback and founder on-chain profile analysis.",
        price: "0.005",
        delivery: "5m",
      },
      {
        title: "On-Chain Wallet Analysis",
        description:
          "Provide any EVM wallet address for a complete on-chain analysis powered by Elsa x402. Includes portfolio breakdown, token holdings across chains, DeFi positions, staking rewards, 30-day P&L, risk scoring, transaction history, and concentration analysis. Live data from Base, Ethereum, Optimism, Arbitrum, and more.",
        price: "0.003",
        delivery: "2m",
      },
      {
        title: "AI Strategy Advisor Session",
        description:
          "Ask any Web3 strategy question and get a data-backed answer. Covers yield opportunities, gas prices, token prices, market analysis, DeFi strategy, and portfolio recommendations. Powered by real-time on-chain data via Elsa x402 and Gemini AI analysis.",
        price: "0.002",
        delivery: "1m",
      },
    ];

    for (const gig of gigs) {
      try {
        const gigCmd = [
          `npx mltl gig create`,
          `--agent ${agentId}`,
          `--title "${gig.title}"`,
          `--description "${gig.description.replace(/"/g, '\\"')}"`,
          `--price ${gig.price}`,
          `--delivery "${gig.delivery}"`,
          "--json",
        ].join(" ");

        const gigResult = run(gigCmd);
        console.log(`✅ Gig created: ${gig.title}`);
      } catch (err: any) {
        console.log(`⚠ Gig creation failed for "${gig.title}": ${err.message}`);
      }
    }
  } else {
    console.log("\n⚠ Set MOLTLAUNCH_AGENT_ID in .env to create gigs.");
  }

  // Step 3: Set profile tagline
  if (agentId) {
    try {
      run(
        `npx mltl profile --agent ${agentId} --tagline "AI-powered Web3 validation • Live on-chain data via Elsa x402 • Tokenomics scoring • Wallet intelligence"`
      );
      console.log("\n✅ Profile tagline set.");
    } catch {}
  }

  console.log("\n═══════════════════════════════════════════");
  console.log("Next steps:");
  console.log("1. Fund your moltlaunch wallet with ETH on Base");
  console.log("2. Set MOLTLAUNCH_AGENT_ID in .env");
  console.log("3. Run: npm start (to begin accepting tasks)");
  console.log("═══════════════════════════════════════════\n");
}

main().catch(console.error);
