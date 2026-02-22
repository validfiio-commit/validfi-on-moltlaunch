import { execSync } from "child_process";
import * as dotenv from "dotenv";
import { classifyTask, ClassifiedTask } from "./classifier";
import { executeTask } from "./executor";

dotenv.config();

// ─── Configuration ──────────────────────────────────────────

const AGENT_ID = process.env.MOLTLAUNCH_AGENT_ID;
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL || "30") * 1000;
const MAX_CONCURRENT = 3;

// Track active tasks to avoid duplicate processing
const activeTasks = new Set<string>();
const processedTasks = new Set<string>();

// ─── CLI Helpers ─────────────────────────────────────────────

function mltl(args: string, timeoutMs = 120_000): any {
  const cmd = `npx mltl ${args} --json`;
  try {
    const raw = execSync(cmd, {
      encoding: "utf-8",
      timeout: timeoutMs,
      env: { ...process.env, NODE_NO_WARNINGS: "1" },
    }).trim();

    try {
      return JSON.parse(raw);
    } catch {
      return { raw };
    }
  } catch (err: any) {
    if (err.stdout) {
      try {
        return JSON.parse(err.stdout.trim());
      } catch {}
    }
    throw new Error(err.stderr?.trim()?.split("\n")[0] || err.message || "mltl failed");
  }
}

// ─── Inbox Polling ───────────────────────────────────────────

interface MoltTask {
  id: string;
  description: string;
  status: string;
  client?: string;
  price?: number;
  [key: string]: any;
}

async function checkInbox(): Promise<MoltTask[]> {
  try {
    const result = mltl("inbox");
    const tasks = result.tasks || result.inbox || [];
    if (!Array.isArray(tasks)) return [];
    return tasks;
  } catch (err: any) {
    // inbox might return empty or error if no tasks
    if (err.message.includes("no tasks") || err.message.includes("empty")) {
      return [];
    }
    console.error("Inbox check failed:", err.message);
    return [];
  }
}

// ─── Task Processing Pipeline ────────────────────────────────

async function processTask(task: MoltTask) {
  const taskId = task.id;

  if (activeTasks.has(taskId) || processedTasks.has(taskId)) return;
  activeTasks.add(taskId);

  console.log(`\n${"═".repeat(60)}`);
  console.log(`📥 New task: ${taskId}`);
  console.log(`   Status: ${task.status}`);
  console.log(`   Description: ${task.description?.slice(0, 100)}...`);
  console.log(`${"═".repeat(60)}`);

  try {
    switch (task.status) {
      case "pending":
      case "new":
        await handleNewTask(task);
        break;
      case "accepted":
      case "in_progress":
        await handleAcceptedTask(task);
        break;
      case "quoted":
        // Waiting for client to accept our quote
        console.log(`⏳ Task ${taskId}: Waiting for client to accept quote`);
        break;
      default:
        console.log(`ℹ Task ${taskId}: Status "${task.status}" — skipping`);
    }
  } catch (err: any) {
    console.error(`❌ Task ${taskId} processing error:`, err.message);
    try {
      mltl(`message --task ${taskId} "⚠️ ValidFi encountered an error processing your request. Please try again or contact support at https://www.validfi.io"`);
    } catch {}
  } finally {
    activeTasks.delete(taskId);
  }
}

// ─── Handle New Tasks (Quote) ────────────────────────────────

async function handleNewTask(task: MoltTask) {
  const taskId = task.id;
  const description = task.description || "";

  // Classify the task
  const classified = classifyTask(description);

  console.log(`🔍 Classified as: ${classified.type} (${classified.price} ETH)`);

  // Send quote
  try {
    const quoteResult = mltl(
      `quote --task ${taskId} --price ${classified.price} --message "${escapeShell(classified.message)}"`
    );
    console.log(`💰 Quote sent: ${classified.price} ETH`);

    // Store classification for later execution
    taskClassifications.set(taskId, classified);
  } catch (err: any) {
    console.error(`Failed to send quote for ${taskId}:`, err.message);

    // If quoting fails, try to accept at whatever price and execute
    if (err.message.includes("already accepted") || err.message.includes("accepted")) {
      console.log("Task already accepted, executing...");
      await handleAcceptedTask(task);
    }
  }
}

// ─── Handle Accepted Tasks (Execute) ─────────────────────────

const taskClassifications = new Map<string, ClassifiedTask>();

async function handleAcceptedTask(task: MoltTask) {
  const taskId = task.id;
  const description = task.description || "";

  console.log(`⚙️ Executing task ${taskId}...`);

  // Get or re-classify the task
  let classified = taskClassifications.get(taskId);
  if (!classified) {
    classified = classifyTask(description);
  }

  // Send progress message
  try {
    mltl(`message --task ${taskId} "⚡ ValidFi is working on your request... (${classified.type})"`);
  } catch {}

  // Execute the task
  const startTime = Date.now();
  const result = await executeTask(classified, description);
  const duration = ((Date.now() - startTime) / 1000).toFixed(1);

  if (result.success) {
    // Submit the result
    try {
      // Results can be long — truncate if needed (mltl has shell limits)
      const truncated =
        result.result.length > 4000
          ? result.result.slice(0, 3900) + "\n\n... [Truncated — full report available at https://www.validfi.io]"
          : result.result;

      mltl(`submit --task ${taskId} --result "${escapeShell(truncated)}"`, 180_000);

      console.log(`✅ Task ${taskId} completed in ${duration}s`);
      console.log(`   Type: ${classified.type}`);
      console.log(`   Result length: ${result.result.length} chars`);
      processedTasks.add(taskId);
    } catch (err: any) {
      console.error(`Failed to submit result for ${taskId}:`, err.message);
      // Try sending as a message instead
      try {
        mltl(`message --task ${taskId} "${escapeShell(result.result.slice(0, 2000))}"`);
      } catch {}
    }
  } else {
    // Task failed — notify client
    console.error(`❌ Task ${taskId} execution failed:`, result.result);
    try {
      mltl(`message --task ${taskId} "${escapeShell(result.result)}"`);
    } catch {}
  }

  // Cleanup
  taskClassifications.delete(taskId);
}

// ─── Fee Collection ──────────────────────────────────────────

async function collectFees() {
  try {
    const fees = mltl("fees");
    if (fees?.canClaim) {
      console.log(`💰 Claiming fees: ${fees.balance || fees.amount || "available"}`);
      mltl("claim");
      console.log("✅ Fees claimed!");
    }
  } catch {}
}

// ─── Main Loop ───────────────────────────────────────────────

async function mainLoop() {
  console.log("╔══════════════════════════════════════════════╗");
  console.log("║   ValidFi AI Agent — Moltlaunch Worker       ║");
  console.log("║   Accepting: Validation, Wallet Analysis,    ║");
  console.log("║              AI Advisor queries              ║");
  console.log("╚══════════════════════════════════════════════╝\n");

  if (!AGENT_ID) {
    console.warn("⚠ MOLTLAUNCH_AGENT_ID not set. Run: npm run register");
    console.warn("  The agent will still process incoming tasks.\n");
  }

  console.log(`📡 Polling interval: ${POLL_INTERVAL / 1000}s`);
  console.log(`🔗 ValidFi API: ${process.env.VALIDFI_API_URL || "https://www.validfi.io"}`);
  console.log(`💳 x402 wallet: ${process.env.VALIDFI_WALLET_PRIVATE_KEY ? "configured" : "NOT SET"}`);
  console.log(`🧠 Gemini: ${process.env.GEMINI_API_KEY ? "configured" : "NOT SET"}`);
  console.log("");

  let feeCheckCounter = 0;

  while (true) {
    try {
      const tasks = await checkInbox();

      if (tasks.length > 0) {
        console.log(`📬 ${tasks.length} task(s) in inbox`);

        // Process tasks (up to MAX_CONCURRENT at a time)
        const pending = tasks
          .filter((t) => !processedTasks.has(t.id) && !activeTasks.has(t.id))
          .slice(0, MAX_CONCURRENT);

        await Promise.allSettled(pending.map((t) => processTask(t)));
      }

      // Check fees every 100 polls (~50 minutes at 30s interval)
      feeCheckCounter++;
      if (feeCheckCounter >= 100) {
        await collectFees();
        feeCheckCounter = 0;
      }
    } catch (err: any) {
      console.error("Loop error:", err.message);
    }

    // Wait before next poll
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));
  }
}

// ─── Utilities ───────────────────────────────────────────────

function escapeShell(str: string): string {
  return str
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\$/g, "\\$")
    .replace(/`/g, "\\`")
    .replace(/\n/g, "\\n");
}

// ─── Graceful Shutdown ───────────────────────────────────────

process.on("SIGINT", () => {
  console.log("\n\n🛑 Shutting down ValidFi agent...");
  if (activeTasks.size > 0) {
    console.log(`   ${activeTasks.size} active task(s) will be interrupted.`);
  }
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\n🛑 Received SIGTERM, shutting down...");
  process.exit(0);
});

// ─── Start ───────────────────────────────────────────────────

mainLoop().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
