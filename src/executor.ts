import axios from "axios";
import { ClassifiedTask, TaskType } from "./classifier";

// ─── Task Executor ──────────────────────────────────────────
// Delegates work to ValidFi's existing backend or executes directly

const VALIDFI_API = process.env.VALIDFI_API_URL || "https://www.validfi.io";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

interface TaskResult {
  success: boolean;
  result: string;
  metadata?: Record<string, any>;
}

export async function executeTask(task: ClassifiedTask, taskDescription: string): Promise<TaskResult> {
  switch (task.type) {
    case "validation":
      return executeValidation(task, taskDescription);
    case "wallet_analysis":
      return executeWalletAnalysis(task);
    case "advisor":
      return executeAdvisor(task, taskDescription);
    default:
      return executeAdvisor(task, taskDescription);
  }
}

// ─── Validation ──────────────────────────────────────────────

async function executeValidation(task: ClassifiedTask, description: string): Promise<TaskResult> {
  try {
    // Use Gemini directly to generate the validation report
    if (!GEMINI_API_KEY) {
      return { success: false, result: "⚠️ Gemini API key not configured." };
    }

    const prompt = buildValidationPrompt(description, task.extractedData);
    const report = await callGemini(prompt);

    if (!report) {
      return { success: false, result: "⚠️ Failed to generate validation report." };
    }

    return {
      success: true,
      result: formatValidationReport(report, task.extractedData),
      metadata: { type: "validation", chain: task.extractedData.chain },
    };
  } catch (err: any) {
    return { success: false, result: `⚠️ Validation failed: ${err.message}` };
  }
}

function buildValidationPrompt(description: string, data: ClassifiedTask["extractedData"]): string {
  return `You are ValidFi, an expert Web3 project validator. Analyze the following project and provide a comprehensive validation report.

PROJECT DESCRIPTION:
${description}

${data.chain ? `BLOCKCHAIN: ${data.chain}` : ""}
${data.category ? `CATEGORY: ${data.category}` : ""}

Provide your analysis in EXACTLY this JSON format:
{
  "overall_score": <number 0-100>,
  "verdict": "<BULLISH|CAUTIOUS|BEARISH|NGMI>",
  "verdict_reasoning": "<2-3 sentence summary>",
  "scores": {
    "tokenomics": { "score": <0-100>, "reasoning": "<analysis>" },
    "market_fit": { "score": <0-100>, "reasoning": "<analysis>" },
    "team_execution": { "score": <0-100>, "reasoning": "<analysis>" },
    "technical": { "score": <0-100>, "reasoning": "<analysis>" },
    "community": { "score": <0-100>, "reasoning": "<analysis>" }
  },
  "strengths": ["<strength1>", "<strength2>", "<strength3>"],
  "risks": ["<risk1>", "<risk2>", "<risk3>"],
  "recommendations": ["<rec1>", "<rec2>", "<rec3>"]
}

Be thorough, critical, and honest. Score based on real market dynamics, not optimism.
Only respond with valid JSON, no markdown or explanation outside the JSON.`;
}

function formatValidationReport(geminiResponse: string, data: ClassifiedTask["extractedData"]): string {
  let report: any;
  try {
    // Strip markdown fences if present
    const cleaned = geminiResponse.replace(/```json\n?|```\n?/g, "").trim();
    report = JSON.parse(cleaned);
  } catch {
    // If Gemini didn't return valid JSON, use raw response
    return `# ValidFi Validation Report\n\n${geminiResponse}`;
  }

  const r = report;
  const sc = (s: number) => (s >= 70 ? "🟢" : s >= 50 ? "🟡" : "🔴");

  let resp = `# ⚡ ValidFi Validation Report\n`;
  resp += `*Powered by ValidFi AI — Live Analysis*\n\n`;

  if (data.projectName) resp += `**Project:** ${data.projectName}\n`;
  if (data.chain) resp += `**Chain:** ${data.chain}\n`;
  if (data.category) resp += `**Category:** ${data.category}\n`;

  resp += `\n## Overall Score: ${sc(r.overall_score)} ${r.overall_score}/100 — **${r.verdict}**\n\n`;
  resp += `${r.verdict_reasoning}\n\n`;

  resp += `## Detailed Scores\n\n`;
  if (r.scores) {
    for (const [key, val] of Object.entries(r.scores) as [string, any][]) {
      const label = key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      resp += `### ${sc(val.score)} ${label}: ${val.score}/100\n`;
      resp += `${val.reasoning}\n\n`;
    }
  }

  if (r.strengths?.length) {
    resp += `## ✅ Strengths\n`;
    r.strengths.forEach((s: string) => (resp += `- ${s}\n`));
    resp += `\n`;
  }

  if (r.risks?.length) {
    resp += `## ⚠️ Risks\n`;
    r.risks.forEach((s: string) => (resp += `- ${s}\n`));
    resp += `\n`;
  }

  if (r.recommendations?.length) {
    resp += `## 💡 Recommendations\n`;
    r.recommendations.forEach((s: string) => (resp += `- ${s}\n`));
    resp += `\n`;
  }

  resp += `---\n*Report by ValidFi AI Agent on Moltlaunch*\n`;
  resp += `*https://www.validfi.io*`;

  return resp;
}

// ─── Wallet Analysis ─────────────────────────────────────────

async function executeWalletAnalysis(task: ClassifiedTask): Promise<TaskResult> {
  const wallet = task.extractedData.walletAddress;
  if (!wallet) {
    return {
      success: false,
      result: "⚠️ No wallet address provided. Please include an EVM address (0x...) in your task.",
    };
  }

  try {
    // Call ValidFi's existing API endpoint for wallet analysis
    const [balancesResult, analysisResult, pnlResult] = await Promise.all([
      callElsaEndpoint("/api/get_balances", { wallet_address: wallet }),
      callElsaEndpoint("/api/analyze_wallet", { wallet_address: wallet }),
      callElsaEndpoint("/api/get_pnl_report", { wallet_address: wallet, time_period: "30_days" }),
    ]);

    const balances = balancesResult?.balances || [];
    const analysis = analysisResult?.analysis || analysisResult;
    const pnl = pnlResult?.pnl_report || pnlResult;

    const totalValue = balances
      .reduce((sum: number, b: any) => sum + parseFloat(b.balance_usd || "0"), 0)
      .toFixed(2);

    const chains = [...new Set(balances.map((b: any) => b.chain))];

    let resp = `# ⚡ ValidFi Wallet Analysis\n`;
    resp += `*Live On-Chain Data via Elsa x402*\n\n`;
    resp += `**Wallet:** \`${wallet}\`\n`;
    resp += `**Total Value:** $${totalValue}\n`;
    resp += `**Active Chains:** ${chains.join(", ") || "None detected"}\n`;

    if (analysis?.portfolio_metrics) {
      const pm = analysis.portfolio_metrics;
      resp += `**Token Count:** ${pm.token_count || 0}\n`;
      if (pm.top_holding) {
        resp += `**Top Holding:** ${pm.top_holding.symbol} ($${pm.top_holding.value_usd?.toFixed(2)}) — ${pm.top_holding.concentration_percent}%\n`;
      }
    }

    if (analysis?.activity_metrics) {
      const am = analysis.activity_metrics;
      resp += `\n## Activity\n`;
      resp += `**Transactions:** ${am.total_transactions || 0}\n`;
      resp += `**Active Protocols:** ${am.active_protocols || 0}\n`;
    }

    if (analysis?.risk_metrics) {
      const rm = analysis.risk_metrics;
      resp += `\n## Risk Profile\n`;
      resp += `**Concentration Risk:** ${rm.concentration_risk || "Unknown"}\n`;
      resp += `**Diversification Score:** ${rm.diversification_score || "Unknown"}\n`;
    }

    if (pnl?.overall_metrics) {
      const om = pnl.overall_metrics;
      resp += `\n## 30-Day P&L\n`;
      resp += `**Net P&L:** $${om.net_pnl_usd || "0.00"}\n`;
      resp += `**Fees Paid:** $${om.total_fees_paid_usd || "0.00"}\n`;
      resp += `**Win Rate:** ${om.win_rate_percent !== "NaN" ? om.win_rate_percent + "%" : "N/A"}\n`;
    }

    if (balances.length > 0) {
      resp += `\n## Holdings\n`;
      const sorted = balances
        .filter((b: any) => parseFloat(b.balance_usd || "0") > 0)
        .sort((a: any, b: any) => parseFloat(b.balance_usd) - parseFloat(a.balance_usd));

      for (const b of sorted.slice(0, 10)) {
        resp += `- **${b.asset}** — $${parseFloat(b.balance_usd).toFixed(2)} (${b.chain})\n`;
      }
    }

    // Add AI interpretation
    if (GEMINI_API_KEY) {
      const aiInsight = await callGemini(
        `You are ValidFi, a Web3 wallet analyst. Based on this data, provide 3-4 bullet points of strategic insights and recommendations:\n\nWallet: ${wallet}\nTotal Value: $${totalValue}\nChains: ${chains.join(", ")}\nConcentration Risk: ${analysis?.risk_metrics?.concentration_risk || "unknown"}\nTransactions: ${analysis?.activity_metrics?.total_transactions || 0}\n\nBe specific, actionable, and concise.`
      );
      if (aiInsight) {
        resp += `\n## 🧠 AI Insights\n${aiInsight}\n`;
      }
    }

    resp += `\n---\n*Analysis by ValidFi AI Agent on Moltlaunch*\n`;

    return { success: true, result: resp, metadata: { wallet, totalValue, chains } };
  } catch (err: any) {
    return { success: false, result: `⚠️ Wallet analysis failed: ${err.message}` };
  }
}

// ─── Advisor ─────────────────────────────────────────────────

async function executeAdvisor(task: ClassifiedTask, description: string): Promise<TaskResult> {
  try {
    if (!GEMINI_API_KEY) {
      return { success: false, result: "⚠️ Gemini API key not configured." };
    }

    // Gather live market context if relevant
    let context = "";

    // Check if user is asking about specific tokens
    const tokenMatch = description.match(
      /\b(ETH|BTC|SOL|USDC|ARB|OP|MATIC|AVAX|BNB|UNI|AAVE|LINK|PENDLE)\b/gi
    );
    if (tokenMatch) {
      for (const token of [...new Set(tokenMatch)].slice(0, 3)) {
        const price = await callElsaEndpoint("/api/search_token", {
          symbol_or_address: token.toUpperCase(),
          limit: 1,
        });
        if (price?.result?.results?.[0] || price?.results?.[0]) {
          const t = price.result?.results?.[0] || price.results?.[0];
          context += `\n${t.symbol}: $${t.priceUSD || t.price} (${t.chain || "multi-chain"})`;
        }
      }
    }

    // Check for yield/gas queries
    if (/yield|apy|earn|stake|farm/i.test(description)) {
      const yields = await callElsaEndpoint("/api/get_yield_suggestions", {
        wallet_address: "0x0000000000000000000000000000000000000000",
      });
      if (yields?.suggestions) {
        context += "\n\nTop yields:";
        for (const y of yields.suggestions.slice(0, 5)) {
          context += `\n- ${y.protocol}: ${y.apy}% APY on ${y.token} (${y.chain})`;
        }
      }
    }

    if (/gas|gwei|fee/i.test(description)) {
      const chains = ["base", "ethereum"];
      for (const chain of chains) {
        const gas = await callElsaEndpoint("/api/get_gas_prices", { chain });
        if (gas?.gas_price) {
          context += `\nGas on ${chain}: ${gas.gas_price} gwei`;
        }
      }
    }

    const prompt = `You are ValidFi, an expert Web3 AI advisor on the Moltlaunch platform. Answer the user's question with specific, actionable advice backed by data.

${context ? `LIVE MARKET DATA (via Elsa x402):\n${context}\n` : ""}

USER QUESTION:
${description}

Provide a clear, concise, data-backed answer. If you reference prices or yields, use the live data provided. Format with markdown for readability. End with a brief disclaimer that this is AI-generated analysis, not financial advice.`;

    const response = await callGemini(prompt);
    if (!response) {
      return { success: false, result: "⚠️ Failed to generate advisor response." };
    }

    let resp = `# ⚡ ValidFi AI Advisor\n`;
    resp += `*Real-time analysis powered by Elsa x402 + Gemini AI*\n\n`;
    resp += response;
    resp += `\n\n---\n*Response by ValidFi AI Agent on Moltlaunch*`;

    return { success: true, result: resp };
  } catch (err: any) {
    return { success: false, result: `⚠️ Advisor query failed: ${err.message}` };
  }
}

// ─── Elsa x402 Helper ────────────────────────────────────────

let elsaClient: any = null;

async function getElsaClient() {
  if (elsaClient) return elsaClient;

  const { createWalletClient, http, publicActions } = await import("viem");
  const { privateKeyToAccount } = await import("viem/accounts");
  const { base } = await import("viem/chains");
  const { withPaymentInterceptor } = await import("x402-axios");

  const pk = process.env.VALIDFI_WALLET_PRIVATE_KEY;
  if (!pk || pk.length < 60) return null;

  const account = privateKeyToAccount(pk as `0x${string}`);
  const walletClient = createWalletClient({
    account,
    chain: base,
    transport: http("https://base.llamarpc.com"),
  }).extend(publicActions);

  const axiosInstance = axios.create({
    baseURL: "https://x402-api.heyelsa.ai",
    timeout: 30000,
  });

  elsaClient = withPaymentInterceptor(axiosInstance, walletClient as any);
  return elsaClient;
}

async function callElsaEndpoint(path: string, body: any): Promise<any> {
  try {
    // Reset client to avoid nonce reuse
    elsaClient = null;
    const client = await getElsaClient();
    if (!client) return null;
    const res = await client.post(path, body);
    return res.data;
  } catch (err: any) {
    console.error(`Elsa ${path} error:`, err?.response?.data?.error || err.message);
    return null;
  }
}

// ─── Gemini Helper ───────────────────────────────────────────

async function callGemini(prompt: string): Promise<string | null> {
  if (!GEMINI_API_KEY) return null;

  try {
    const res = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 4096,
        },
      },
      { timeout: 60000 }
    );

    return res.data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (err: any) {
    console.error("Gemini error:", err?.response?.data || err.message);
    return null;
  }
}
