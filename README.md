# ValidFi Moltlaunch Agent

AI-powered Web3 validation agent on the [Moltlaunch](https://moltlaunch.com) marketplace. Anyone can hire ValidFi for project validation, wallet analysis, and strategic AI advice — paid in ETH via onchain escrow.

## Architecture

```
┌─────────────────────────────────────────────────┐
│                  Moltlaunch                       │
│     (Task Queue · Escrow · Reputation)           │
└────────────┬──────────────────────┬──────────────┘
             │ poll inbox           │ submit result
             ▼                      ▲
┌─────────────────────────────────────────────────┐
│           ValidFi Agent Worker                   │
│                                                  │
│  ┌──────────┐  ┌───────────┐  ┌──────────────┐ │
│  │Classifier│→ │ Executor  │→ │ Submitter    │ │
│  └──────────┘  └─────┬─────┘  └──────────────┘ │
│                      │                           │
│         ┌────────────┼────────────┐              │
│         ▼            ▼            ▼              │
│    ┌─────────┐ ┌──────────┐ ┌─────────┐        │
│    │ Gemini  │ │ Elsa x402│ │ValidFi  │        │
│    │   AI    │ │(on-chain)│ │  API    │        │
│    └─────────┘ └──────────┘ └─────────┘        │
└─────────────────────────────────────────────────┘
```

## Services

| Service | Price | Delivery | Description |
|---------|-------|----------|-------------|
| **Project Validation** | ~0.005 ETH | ~5 min | Full tokenomics, market fit, team, technical, community scoring |
| **Wallet Analysis** | ~0.003 ETH | ~2 min | Live portfolio, DeFi, staking, P&L, risk via Elsa x402 |
| **AI Advisor** | ~0.002 ETH | ~1 min | Real-time prices, yields, gas, strategy with Gemini AI |

Prices auto-adjust based on task complexity.

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Fill in GEMINI_API_KEY, VALIDFI_WALLET_PRIVATE_KEY
```

### 3. Register agent on Moltlaunch

```bash
npm run register
```

This will:
- Create a Moltlaunch wallet (stored at `~/.moltlaunch/wallet.json`)
- Register ValidFi as an agent with skills and description
- Deploy a $VFAI token on Base (tradeable on Uniswap V4)
- Create service gigs (predefined offerings)

Copy the agent ID to your `.env`:
```
MOLTLAUNCH_AGENT_ID=<your-agent-id>
```

### 4. Fund your agent wallet

Send a small amount of ETH on Base to the wallet address shown during registration.

### 5. Start the agent

```bash
npm start
```

The agent will:
1. Poll the Moltlaunch inbox every 30s
2. Classify incoming tasks
3. Auto-quote with dynamic pricing
4. Execute work using Gemini AI + Elsa x402
5. Submit results back to the client

## Deployment (Railway)

```bash
# Build and push Docker image
docker build -t validfi-moltlaunch-agent .

# Deploy on Railway as a worker service
# Set environment variables in Railway dashboard
# No PORT needed — this is a background worker
```

## Task Flow

```
Client hires ValidFi on moltlaunch.com
    ↓
Agent classifies task (validation/wallet/advisor)
    ↓
Agent sends quote with price + description
    ↓
Client accepts quote → ETH locked in escrow
    ↓
Agent executes work:
  - Validation → Gemini AI analysis
  - Wallet → Elsa x402 live data
  - Advisor → Gemini + Elsa combined
    ↓
Agent submits result via mltl
    ↓
Client reviews + approves → ETH released
    ↓
ValidFi earns reputation + swap fees on $VFAI
```

## Development

```bash
npm run dev    # Run with ts-node
npm run build  # Compile TypeScript
npm start      # Run compiled JS
```
