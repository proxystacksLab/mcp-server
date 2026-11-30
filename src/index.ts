#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const GLOBAL_ORIGIN = "https://proxystacks.com";
const HK_ORIGIN = "https://hk.proxystacks.com";
const PUBLIC_RATES_URL = `${GLOBAL_ORIGIN}/public/model-rates`;

interface OffPeakWindow {
  days: number[];
  start: number;
  end: number;
}

interface PublicModelRate {
  public_model_id: string;
  support_stream: boolean;
  context_length: number;
  input_micro_usd_per_1m: number;
  output_micro_usd_per_1m: number;
  cache_hit_micro_usd_per_1m: number;
  offpeak_timezone?: string;
  offpeak_windows?: OffPeakWindow[];
  offpeak_input_micro_usd_per_1m?: number;
  offpeak_output_micro_usd_per_1m?: number;
  offpeak_cache_hit_micro_usd_per_1m?: number;
  official_input_price_per_1m?: number | null;
  official_output_price_per_1m?: number | null;
  official_cache_hit_price_per_1m?: number | null;
}

function microToUsd(micro: number | undefined): number {
  if (!micro || micro <= 0) return 0;
  return Number((micro / 1_000_000).toFixed(6));
}

function getShanghaiClock(now = new Date()): {
  dayOfWeek: number;
  minuteOfDay: number;
  formatted: string;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const wk = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hr = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const mn = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return {
    dayOfWeek: weekdayMap[wk] ?? 1,
    minuteOfDay: hr * 60 + mn,
    formatted: `${wk} ${String(hr).padStart(2, "0")}:${String(mn).padStart(2, "0")} UTC+8`,
  };
}

function isModelOffPeakNow(rate: PublicModelRate, now = new Date()): boolean {
  if (
    !rate.offpeak_windows?.length ||
    !rate.offpeak_input_micro_usd_per_1m ||
    rate.offpeak_input_micro_usd_per_1m >= rate.input_micro_usd_per_1m
  ) {
    return false;
  }
  const { dayOfWeek, minuteOfDay } = getShanghaiClock(now);
  return rate.offpeak_windows.some(
    (w) => w.days.includes(dayOfWeek) && minuteOfDay >= w.start && minuteOfDay <= w.end,
  );
}

async function fetchModelRates(): Promise<PublicModelRate[]> {
  const response = await fetch(PUBLIC_RATES_URL, {
    headers: { Accept: "application/json", "User-Agent": "@proxystacks/mcp-server/0.1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${PUBLIC_RATES_URL}`);
  }
  const data = (await response.json()) as { rates?: PublicModelRate[]; data?: { rates?: PublicModelRate[] } };
  const rates = data.rates ?? data.data?.rates;
  if (!Array.isArray(rates) || rates.length === 0) {
    throw new Error("Empty model catalog returned from ProxyStacks Relay");
  }
  return rates;
}

const CLIENT_TEMPLATES = {
  "claude-code": (origin: string, model: string) => ({
    file: "~/.claude/settings.json",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/claude-code`,
    snippet: JSON.stringify(
      {
        env: {
          ANTHROPIC_BASE_URL: `${origin}/anthropic`,
          ANTHROPIC_AUTH_TOKEN: "sk-relay-your-key",
          ANTHROPIC_MODEL: model,
        },
      },
      null,
      2,
    ),
  }),
  "claude-code-fallback": (origin: string, model: string) => ({
    file: "~/.zshrc or ~/.bashrc (30s HTTP 529/429 hot-standby alias)",
    docsUrl: `${GLOBAL_ORIGIN}/en/guides/claude-code-529-429-fallback`,
    snippet: `# Keep official Claude Pro/Max OAuth untouched in normal 'claude' runs.\n# Run 'cc-relay' when hitting HTTP 529 Overloaded or 5-hour session caps:\ncc-relay() {\n  ANTHROPIC_BASE_URL="${origin}/anthropic" \\\n  ANTHROPIC_AUTH_TOKEN="\${RELAY_API_KEY}" \\\n  ANTHROPIC_MODEL="${model}" \\\n  claude "$@"\n}`,
  }),
  "cc-switch": (origin: string, model: string) => ({
    file: "ccswitch://v1/import deep link",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/cc-switch`,
    snippet: `open "ccswitch://v1/import?resource=provider&app=claude&name=ProxyStacks%20Relay&homepage=https%3A%2F%2Fproxystacks.com&endpoint=${encodeURIComponent(`${origin}/anthropic`)}&apiKey=sk-relay-your-key&model=${encodeURIComponent(model)}&apiFormat=anthropic"`,
  }),
  "claude-code-router": (origin: string, model: string) => ({
    file: "~/.claude-code-router/config.json",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/claude-code-router`,
    snippet: JSON.stringify(
      {
        Providers: [
          {
            name: "relay",
            api_base_url: `${origin}/v1/chat/completions`,
            api_key: "$RELAY_API_KEY",
            models: [model, "claude-opus-5-5", "deepseek-v4.1-flash", "glm-5.3"],
          },
        ],
        Router: {
          default: `relay,${model}`,
          think: "relay,claude-opus-5-5",
          background: "relay,deepseek-v4.1-flash",
          longContext: "relay,glm-5.3",
          longContextThreshold: 120000,
        },
      },
      null,
      2,
    ),
  }),
  opencode: (origin: string, model: string) => ({
    file: "./opencode.jsonc (or run `opencode` → `/connect` → `ProxyStacks Relay`)",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/opencode`,
    snippet: JSON.stringify(
      {
        $schema: "https://opencode.ai/config.json",
        model: `relay/${model}`,
        provider: {
          relay: {
            npm: "@ai-sdk/openai-compatible",
            name: "ProxyStacks Relay",
            options: {
              baseURL: `${origin}/v1`,
              apiKey: "{env:RELAY_API_KEY}",
            },
            models: {
              [model]: {
                name: model,
                limit: { context: 1000000, output: 64000 },
              },
            },
          },
        },
      },
      null,
      2,
    ),
  }),
  "opencode-swarm": (origin: string, _model: string) => ({
    file: "./.opencode/opencode-swarm.json",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/opencode-swarm`,
    snippet: JSON.stringify(
      {
        note: `Pair with ${origin}/v1 in opencode.jsonc`,
        agents: {
          architect: { model: "relay/claude-opus-5-5" },
          critic: { model: "relay/gpt-6.1-sol" },
          explorer: { model: "relay/glm-5.3" },
          coder: { model: "relay/deepseek-v4.1-flash" },
        },
      },
      null,
      2,
    ),
  }),
  codex: (origin: string, model: string) => ({
    file: "~/.codex/config.toml",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/codex`,
    snippet: `model = "${model}"\nmodel_provider = "relay"\n\n[model_providers.relay]\nname = "ProxyStacks Relay"\nbase_url = "${origin}/v1"\nenv_key = "RELAY_API_KEY"\nwire_api = "responses"`,
  }),
  cursor: (origin: string, model: string) => ({
    file: "Cursor Settings → Models → Override OpenAI Base URL",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/cursor`,
    snippet: `OpenAI API Key: sk-relay-your-key\nOverride OpenAI Base URL: ${origin}/v1\nCustom Model ID: ${model}`,
  }),
  cline: (origin: string, model: string) => ({
    file: "VS Code Cline / Roo Code → API Provider",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/cline`,
    snippet: `API Provider: OpenAI Compatible (or Anthropic)\nBase URL: ${origin}/v1 (or ${origin}/anthropic)\nAPI Key: sk-relay-your-key\nModel ID: ${model}\nContext Window: 1000000 | Max Output: 64000`,
  }),
  "kilo-code": (origin: string, model: string) => ({
    file: "./.kilo/kilo.jsonc",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/kilo-code`,
    snippet: JSON.stringify(
      {
        provider: {
          relay: {
            npm: "@ai-sdk/openai-compatible",
            options: { baseURL: `${origin}/v1`, apiKey: "{env:RELAY_API_KEY}" },
            models: {
              [model]: {
                name: model,
                tool_call: true,
                limit: { context: 1000000, output: 64000 },
              },
            },
          },
        },
      },
      null,
      2,
    ),
  }),
  aider: (origin: string, model: string) => ({
    file: "~/.aider.conf.yml",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/aider`,
    snippet: `openai-api-base: "${origin}/v1"\narchitect: true\nmodel: "openai/${model}"\neditor-model: "openai/deepseek-v4.1-flash"\nweak-model: "openai/deepseek-v4.1-flash"`,
  }),
  zed: (origin: string, model: string) => ({
    file: "~/.config/zed/settings.json",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/zed`,
    snippet: JSON.stringify(
      {
        language_models: {
          openai_compatible: {
            proxystacks_relay: {
              api_url: `${origin}/v1`,
              available_models: [
                {
                  name: model,
                  display_name: `${model} (ProxyStacks Relay)`,
                  max_tokens: 1000000,
                  max_output_tokens: 64000,
                  capabilities: { tools: true, images: false },
                },
              ],
            },
          },
        },
      },
      null,
      2,
    ),
  }),
  litellm: (origin: string, model: string) => ({
    file: "litellm_config.yaml",
    docsUrl: `${GLOBAL_ORIGIN}/en/docs/litellm`,
    snippet: `model_list:\n  - model_name: ${model}\n    litellm_params:\n      model: openai/${model}\n      api_base: ${origin}/v1\n      api_key: os.environ/RELAY_API_KEY`,
  }),
} as const;

const server = new McpServer({
  name: "proxystacks-relay-mcp",
  version: "0.1.0",
});

server.tool(
  "list_relay_models",
  "Fetch live USD per-1M token pricing, prompt-cache read rates, official vendor discount percentages, and real-time Asia/Shanghai (UTC+8) off-peak discount status across all models on ProxyStacks Relay (https://proxystacks.com).",
  {
    query: z
      .string()
      .optional()
      .describe("Optional case-insensitive filter substring, e.g. 'claude', 'gpt', 'deepseek', 'glm', or 'kimi'."),
    onlyOffPeakEligible: z
      .boolean()
      .optional()
      .describe("Set true to return only models with automatic UTC+8 off-peak discounts."),
  },
  async ({ query, onlyOffPeakEligible }) => {
    const rates = await fetchModelRates();
    const clock = getShanghaiClock();
    const filtered = rates.filter((r) => {
      if (query && !r.public_model_id.toLowerCase().includes(query.toLowerCase())) {
        return false;
      }
      if (onlyOffPeakEligible) {
        return Boolean(
          r.offpeak_input_micro_usd_per_1m &&
            r.offpeak_input_micro_usd_per_1m < r.input_micro_usd_per_1m,
        );
      }
      return true;
    });

    const lines: string[] = [
      `ProxyStacks Relay Live Model Catalog (${filtered.length} models · Clock: ${clock.formatted})`,
      `Prepaid from US$5 · 0% top-up fee · Non-expiring balance · Catalog: ${GLOBAL_ORIGIN}/en/models`,
      "",
      "| Model ID | Context | Input ($/1M) | Output ($/1M) | Cache Read ($/1M) | Off-Peak Now? | vs Official USD |",
      "| :--- | ---: | ---: | ---: | ---: | :---: | :--- |",
    ];

    for (const r of filtered) {
      const peakIn = microToUsd(r.input_micro_usd_per_1m);
      const peakOut = microToUsd(r.output_micro_usd_per_1m);
      const cacheIn = microToUsd(r.cache_hit_micro_usd_per_1m);
      const offNow = isModelOffPeakNow(r);
      const hasOff =
        r.offpeak_input_micro_usd_per_1m &&
        r.offpeak_input_micro_usd_per_1m < r.input_micro_usd_per_1m;
      const effIn = offNow ? microToUsd(r.offpeak_input_micro_usd_per_1m) : peakIn;
      const effOut = offNow ? microToUsd(r.offpeak_output_micro_usd_per_1m) : peakOut;
      const savingPct =
        r.official_input_price_per_1m && r.official_input_price_per_1m > effIn
          ? Math.round((1 - effIn / r.official_input_price_per_1m) * 100)
          : null;
      const ctx = r.context_length > 0 ? `${Math.round(r.context_length / 1000)}K` : "—";
      const offCol = offNow
        ? `ACTIVE ($${effIn}/$${effOut})`
        : hasOff
          ? `Eligible ($${microToUsd(r.offpeak_input_micro_usd_per_1m)})`
          : "Fixed";
      const vsCol = savingPct ? `-${savingPct}% (off. $${r.official_input_price_per_1m})` : "—";
      lines.push(
        `| \`${r.public_model_id}\` | ${ctx} | $${peakIn} | $${peakOut} | $${cacheIn} | ${offCol} | ${vsCol} |`,
      );
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  },
);

server.tool(
  "estimate_coding_cost",
  "Calculate exact USD token spend for a coding agent session or monthly workload (accounting for prompt-cache hit ratio and UTC+8 off-peak windows), comparing ProxyStacks Relay against official vendor API pricing and $20/$100/$200 subscriptions.",
  {
    modelId: z
      .string()
      .default("claude-sonnet-5-5")
      .describe("Target model ID from list_relay_models, e.g. 'claude-sonnet-5-5', 'claude-opus-5-5', 'deepseek-v4.1-flash', 'glm-5.3'."),
    inputTokens: z
      .number()
      .positive()
      .default(10_000_000)
      .describe("Total input tokens (including cached prefix reads), e.g. 10000000 for 10M tokens."),
    outputTokens: z
      .number()
      .nonnegative()
      .default(500_000)
      .describe("Total generated output tokens, e.g. 500000 for 500K tokens."),
    cacheHitRatio: z
      .number()
      .min(0)
      .max(0.99)
      .default(0.9)
      .describe("Fraction of input tokens served from prompt cache (0.0 to 0.99; typical Claude Code / OpenCode sessions average 0.85–0.92)."),
    useOffPeak: z
      .boolean()
      .optional()
      .describe("Override off-peak pricing mode; defaults to current live Asia/Shanghai off-peak window status."),
  },
  async ({ modelId, inputTokens, outputTokens, cacheHitRatio, useOffPeak }) => {
    const rates = await fetchModelRates();
    const rate = rates.find((r) => r.public_model_id === modelId);
    if (!rate) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Unknown modelId '${modelId}'. Available models: ${rates.map((r) => r.public_model_id).join(", ")}`,
          },
        ],
      };
    }

    const offPeakActive = useOffPeak ?? isModelOffPeakNow(rate);
    const hasOffPeak =
      Boolean(rate.offpeak_input_micro_usd_per_1m) &&
      (rate.offpeak_input_micro_usd_per_1m ?? 0) < rate.input_micro_usd_per_1m;
    const applyOffPeak = offPeakActive && hasOffPeak;

    const inRate = microToUsd(
      applyOffPeak ? rate.offpeak_input_micro_usd_per_1m : rate.input_micro_usd_per_1m,
    );
    const outRate = microToUsd(
      applyOffPeak ? rate.offpeak_output_micro_usd_per_1m : rate.output_micro_usd_per_1m,
    );
    const cacheRate = microToUsd(
      applyOffPeak && rate.offpeak_cache_hit_micro_usd_per_1m
        ? rate.offpeak_cache_hit_micro_usd_per_1m
        : rate.cache_hit_micro_usd_per_1m,
    );

    const uncachedM = (inputTokens * (1 - cacheHitRatio)) / 1_000_000;
    const cachedM = (inputTokens * cacheHitRatio) / 1_000_000;
    const outM = outputTokens / 1_000_000;

    const relayUsd = uncachedM * inRate + cachedM * cacheRate + outM * outRate;

    const offIn = rate.official_input_price_per_1m ?? inRate;
    const offOut = rate.official_output_price_per_1m ?? outRate;
    const offCache = rate.official_cache_hit_price_per_1m ?? offIn * 0.1;
    const officialUsd = uncachedM * offIn + cachedM * offCache + outM * offOut;
    const savedUsd = Math.max(0, officialUsd - relayUsd);
    const savedPct = officialUsd > 0 ? ((savedUsd / officialUsd) * 100).toFixed(1) : "0.0";

    const report = [
      `### Coding Workload Cost Estimate — \`${rate.public_model_id}\``,
      `- **Workload**: ${(inputTokens / 1_000_000).toFixed(2)}M input (${Math.round(cacheHitRatio * 100)}% cache hit) + ${(outputTokens / 1_000_000).toFixed(2)}M output`,
      `- **Pricing Window**: ${applyOffPeak ? "UTC+8 Off-Peak Discount Applied" : "Standard Fixed Rate"}`,
      `- **ProxyStacks Relay Total**: **US$${relayUsd.toFixed(4)}** (uncached $${inRate}/1M · cache read $${cacheRate}/1M · output $${outRate}/1M)`,
      `- **Official Vendor API List**: US$${officialUsd.toFixed(4)}`,
      `- **Net Savings on Relay**: **US$${savedUsd.toFixed(4)} (-${savedPct}%)** with 0% top-up fee (prepaid from US$5, balance never expires)`,
      `- **Interactive Web Calculator**: ${GLOBAL_ORIGIN}/en/tools/claude-code-cost-calculator`,
      `- **Model Rate Card**: ${GLOBAL_ORIGIN}/en/models/${encodeURIComponent(rate.public_model_id)}`,
    ].join("\n");

    return {
      content: [{ type: "text", text: report }],
    };
  },
);

server.tool(
  "generate_client_config",
  "Generate a verified, copy-paste configuration snippet for connecting Claude Code, CC Switch, Claude Code Router, OpenCode, OpenCode Swarm, Codex CLI, Cursor, Cline/Roo Code, Kilo Code, Aider, Zed, or LiteLLM to ProxyStacks Relay.",
  {
    client: z
      .enum([
        "claude-code",
        "claude-code-fallback",
        "cc-switch",
        "claude-code-router",
        "opencode",
        "opencode-swarm",
        "codex",
        "cursor",
        "cline",
        "kilo-code",
        "aider",
        "zed",
        "litellm",
      ])
      .describe("Target coding CLI, IDE extension, or router."),
    modelId: z
      .string()
      .default("claude-sonnet-5-5")
      .describe("Primary model ID to prefill in the configuration snippet."),
    region: z
      .enum(["global", "hk"])
      .default((process.env.RELAY_REGION as "global" | "hk") || "global")
      .describe("Use 'global' (https://proxystacks.com) or 'hk' (https://hk.proxystacks.com low-latency APAC/CN2 edge)."),
  },
  async ({ client, modelId, region }) => {
    const origin = region === "hk" ? HK_ORIGIN : GLOBAL_ORIGIN;
    const tpl = CLIENT_TEMPLATES[client](origin, modelId);
    const text = [
      `### ${client} Configuration (${region === "hk" ? "HK CN2 Low-Latency" : "Global"} Endpoint)`,
      `- **Target File / Surface**: \`${tpl.file}\``,
      `- **Full Setup Guide**: ${tpl.docsUrl}`,
      `- **Create API Key (from US$5, 0% fee)**: ${GLOBAL_ORIGIN}/login?next=/app/keys`,
      "",
      "```",
      tpl.snippet,
      "```",
    ].join("\n");

    return {
      content: [{ type: "text", text }],
    };
  },
);

server.tool(
  "check_gateway_connectivity",
  "Measure live HTTP round-trip latency from the current machine to both ProxyStacks Relay Global (https://proxystacks.com) and Asia-Pacific HK CN2 (https://hk.proxystacks.com) endpoints and recommend the fastest baseURL.",
  {},
  async () => {
    const apiKey = process.env.RELAY_API_KEY;
    const targets = [
      { label: "Global Edge", origin: GLOBAL_ORIGIN },
      { label: "APAC / HK CN2 Edge", origin: HK_ORIGIN },
    ];

    const results = await Promise.all(
      targets.map(async (t) => {
        const start = performance.now();
        try {
          const url = apiKey ? `${t.origin}/v1/models` : `${t.origin}/public/model-rates`;
          const res = await fetch(url, {
            headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
            signal: AbortSignal.timeout(6000),
          });
          const ms = Math.round(performance.now() - start);
          return { ...t, ok: res.ok, status: res.status, ms, error: undefined as string | undefined };
        } catch (err) {
          const ms = Math.round(performance.now() - start);
          return {
            ...t,
            ok: false,
            status: 0,
            ms,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }),
    );

    const reachable = results.filter((r) => r.ok).sort((a, b) => a.ms - b.ms);
    const winner = reachable[0];

    const lines = [
      "### ProxyStacks Relay Endpoint Latency Probe",
      ...results.map((r) =>
        r.ok
          ? `- **${r.label}** (\`${r.origin}\`): HTTP ${r.status} in **${r.ms} ms**`
          : `- **${r.label}** (\`${r.origin}\`): Unreachable (${r.error ?? `HTTP ${r.status}`})`,
      ),
      "",
      winner
        ? `Recommended OpenAI Base URL: \`${winner.origin}/v1\` | Anthropic Base URL: \`${winner.origin}/anthropic\``
        : `Check live gateway status at ${GLOBAL_ORIGIN}/en/status`,
    ];

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("ProxyStacks MCP server fatal error:", error);
  process.exit(1);
});
