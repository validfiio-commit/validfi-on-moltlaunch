// ─── Task Classification & Pricing ─────────────────────────
// Analyzes incoming task descriptions to determine service type and price

export type TaskType = "validation" | "wallet_analysis" | "advisor" | "unknown";

export interface ClassifiedTask {
  type: TaskType;
  price: number; // in ETH
  message: string; // quote message to client
  extractedData: {
    walletAddress?: string;
    projectName?: string;
    projectDescription?: string;
    chain?: string;
    category?: string;
    question?: string;
  };
}

// ─── Pricing ────────────────────────────────────────────────

const BASE_PRICES: Record<TaskType, number> = {
  validation: parseFloat(process.env.PRICE_VALIDATION || "0.005"),
  wallet_analysis: parseFloat(process.env.PRICE_WALLET_ANALYSIS || "0.003"),
  advisor: parseFloat(process.env.PRICE_ADVISOR || "0.002"),
  unknown: 0.003,
};

// Complexity multipliers
function complexityMultiplier(text: string): number {
  const words = text.split(/\s+/).length;
  if (words > 200) return 1.5; // Very detailed request
  if (words > 100) return 1.25;
  if (words > 50) return 1.1;
  return 1.0;
}

// ─── Classification ──────────────────────────────────────────

const WALLET_PATTERNS = [
  /\b(analyz|scan|check|review|inspect|audit)\b.*\b(wallet|address|portfolio)\b/i,
  /\b(wallet|address|portfolio)\b.*\b(analyz|scan|check|review|inspect|audit)\b/i,
  /\b0x[a-fA-F0-9]{40}\b/,
  /\b(my wallet|my portfolio|my holdings|on-?chain profile)\b/i,
  /\b(balance|holdings?|tokens?|positions?)\b.*\b(wallet|address|0x)\b/i,
];

const VALIDATION_PATTERNS = [
  /\b(validat|evaluat|assess|review|scor|rat|analyz)\b.*\b(project|idea|concept|protocol|dapp|token|startup)\b/i,
  /\b(project|idea|concept|protocol|dapp|token|startup)\b.*\b(validat|evaluat|assess|review|scor|rat|analyz)\b/i,
  /\b(tokenomics|market fit|feasibility|viability)\b/i,
  /\b(is this|should i|does this|will this|can this)\b.*\b(good|viable|work|succeed|worth)\b/i,
  /\b(bullish|bearish|cautious)\b.*\b(on|about|for)\b/i,
  /\bweb3\s+(idea|project|startup|concept)\b/i,
  /\b(defi|nft|dao|gamefi|rwа|social.?fi)\b.*\b(project|platform|protocol)\b/i,
];

const ADVISOR_PATTERNS = [
  /\b(price|cost|worth|value)\b.*\b(of|for|is)\b.*\b(eth|btc|sol|token)\b/i,
  /\b(yield|apy|apr|staking|farming|earn)\b/i,
  /\b(gas price|gas fee|gwei)\b/i,
  /\b(strateg|recommend|suggest|advic|should i|what.*(buy|sell|hold|stake))\b/i,
  /\b(market|trend|outlook|forecast)\b/i,
  /\b(best|top|highest|lowest)\b.*\b(yield|apy|return|chain|protocol)\b/i,
];

export function classifyTask(taskDescription: string): ClassifiedTask {
  const desc = taskDescription.trim();
  const lower = desc.toLowerCase();

  // Extract wallet address if present
  const walletMatch = desc.match(/\b(0x[a-fA-F0-9]{40})\b/);
  const walletAddress = walletMatch ? walletMatch[1] : undefined;

  // Check patterns in priority order
  let type: TaskType = "unknown";
  let score = { validation: 0, wallet_analysis: 0, advisor: 0 };

  for (const p of WALLET_PATTERNS) {
    if (p.test(desc)) score.wallet_analysis += 2;
  }
  if (walletAddress) score.wallet_analysis += 3;

  for (const p of VALIDATION_PATTERNS) {
    if (p.test(desc)) score.validation += 2;
  }

  for (const p of ADVISOR_PATTERNS) {
    if (p.test(desc)) score.advisor += 2;
  }

  // Determine winner
  const maxScore = Math.max(score.validation, score.wallet_analysis, score.advisor);
  if (maxScore === 0) {
    // Default: if has wallet address → wallet analysis, otherwise advisor
    type = walletAddress ? "wallet_analysis" : "advisor";
  } else if (score.wallet_analysis === maxScore) {
    type = "wallet_analysis";
  } else if (score.validation === maxScore) {
    type = "validation";
  } else {
    type = "advisor";
  }

  // Calculate price
  const multiplier = complexityMultiplier(desc);
  const price = parseFloat((BASE_PRICES[type] * multiplier).toFixed(4));

  // Extract relevant data
  const extractedData: ClassifiedTask["extractedData"] = {};

  if (walletAddress) extractedData.walletAddress = walletAddress;

  // Extract chain
  const chainMatch = lower.match(
    /\b(ethereum|base|arbitrum|polygon|optimism|avalanche|solana|bnb|sui|aptos)\b/
  );
  if (chainMatch) extractedData.chain = chainMatch[1];

  // Extract category for validation
  const categoryMatch = lower.match(
    /\b(defi|nft|dao|gaming|gamefi|infrastructure|social|ai|rwa|socialfi)\b/
  );
  if (categoryMatch) extractedData.category = categoryMatch[1].toUpperCase();

  // For advisor, the whole description is the question
  if (type === "advisor") extractedData.question = desc;

  // For validation, try to extract project name
  const nameMatch = desc.match(
    /(?:called?|named?|project|idea|protocol)\s+["']?([A-Z][a-zA-Z0-9]+)["']?/
  );
  if (nameMatch) extractedData.projectName = nameMatch[1];
  if (type === "validation") extractedData.projectDescription = desc;

  // Build quote message
  const message = buildQuoteMessage(type, price, extractedData);

  return { type, price, message, extractedData };
}

function buildQuoteMessage(
  type: TaskType,
  price: number,
  data: ClassifiedTask["extractedData"]
): string {
  switch (type) {
    case "validation":
      return [
        `⚡ ValidFi Project Validation — ${price} ETH`,
        "",
        "I'll analyze your project across 5 dimensions:",
        "• Tokenomics & Token Design",
        "• Market Fit & Competitive Landscape",
        "• Team & Founder On-Chain Profile",
        "• Technical Feasibility",
        "• Community & Growth Potential",
        "",
        "You'll receive a scored report (0-100) with a verdict",
        "(BULLISH / CAUTIOUS / BEARISH) and actionable feedback.",
        data.chain ? `\nChain: ${data.chain}` : "",
        data.category ? `Category: ${data.category}` : "",
        "",
        "Estimated delivery: ~5 minutes",
      ]
        .filter(Boolean)
        .join("\n");

    case "wallet_analysis":
      return [
        `⚡ ValidFi Wallet Analysis — ${price} ETH`,
        "",
        `Analyzing ${data.walletAddress ? `wallet ${data.walletAddress.slice(0, 8)}...${data.walletAddress.slice(-4)}` : "your wallet"} with live on-chain data via Elsa x402:`,
        "• Portfolio breakdown & total value",
        "• Token holdings across all chains",
        "• DeFi positions & staking rewards",
        "• 30-day P&L report",
        "• Risk scoring & concentration analysis",
        "• Transaction activity metrics",
        "",
        "Estimated delivery: ~2 minutes",
      ].join("\n");

    case "advisor":
      return [
        `⚡ ValidFi AI Advisor — ${price} ETH`,
        "",
        "I'll answer your question with real-time data from:",
        "• Live token prices via Elsa x402",
        "• Current yield opportunities",
        "• Gas prices across chains",
        "• Strategic market analysis via Gemini AI",
        "",
        "Estimated delivery: ~1 minute",
      ].join("\n");

    default:
      return `⚡ ValidFi — ${price} ETH\n\nI'll analyze your request and provide a comprehensive response with live on-chain data.\n\nEstimated delivery: ~5 minutes`;
  }
}
