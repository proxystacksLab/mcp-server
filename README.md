# @proxystacks/mcp-server

<!-- mcp-name: com.proxystacks/relay-mcp -->

Official [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for **[ProxyStacks Relay](https://proxystacks.com)** — the pay-as-you-go multi-model API gateway for coding agents (`Claude Code`, `OpenCode`, `Codex CLI`, `Cursor`, `Cline`, `Kilo Code`, `Aider`, and `Zed`).

All pricing lookup, off-peak schedule detection, token cost estimation, latency probing, and configuration generator tools run **zero-config without requiring an API key**.

---

## Included MCP Tools

| Tool | Description | Requires API Key? |
| :--- | :--- | :---: |
| `list_relay_models` | Fetches live USD per-1M token rates from [`/public/model-rates`](https://proxystacks.com/public/model-rates), evaluates real-time `Asia/Shanghai` (`UTC+8`) off-peak window status, and shows savings vs official vendor list prices (e.g. **-50%** on Claude 5.5, **-30%** on GPT-6.1 Sol, **$0.0895/1M** off-peak on DeepSeek V4.1 Flash). | No |
| `estimate_coding_cost` | Computes exact session or monthly USD spend factoring in `0%–99%` prompt-cache hit ratios and off-peak windows vs official API pricing. Mirrors the [Claude Code Cost Calculator](https://proxystacks.com/en/tools/claude-code-cost-calculator). | No |
| `generate_client_config` | Generates ready-to-paste snippets for `claude-code`, `claude-code-fallback` ([HTTP 529/429 hot-standby](https://proxystacks.com/en/guides/claude-code-529-429-fallback)), `cc-switch`, `claude-code-router`, `opencode`, `opencode-swarm`, `codex`, `cursor`, `cline`, `kilo-code`, `aider`, `zed`, and `litellm`. | No |
| `check_gateway_connectivity` | Measures live round-trip latency to both Global (`https://proxystacks.com`) and Asia-Pacific HK CN2 (`https://hk.proxystacks.com`) edges and recommends the lowest-latency `baseURL`. | Optional (`RELAY_API_KEY`) |

---

## Quick Start

### Claude Code

```bash
claude mcp add proxystacks -- npx -y @proxystacks/mcp-server
```

### Cursor / Cline / Kilo Code / Zed (`mcp.json`)

```json
{
  "mcpServers": {
    "proxystacks": {
      "command": "npx",
      "args": ["-y", "@proxystacks/mcp-server"]
    }
  }
}
```

### OpenCode (`opencode.jsonc`)

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "proxystacks": {
      "type": "local",
      "command": ["npx", "-y", "@proxystacks/mcp-server"],
      "enabled": true
    }
  }
}
```

---

## Documentation & Links

- **Gateway Overview & Prepaid Billing (from US$5, 0% top-up fee, non-expiring)**: [https://proxystacks.com/en/pricing](https://proxystacks.com/en/pricing)
- **Live 21-Model Rate Catalog**: [https://proxystacks.com/en/models](https://proxystacks.com/en/models)
- **Interactive Claude Code & Coding Agent Cost Calculator**: [https://proxystacks.com/en/tools/claude-code-cost-calculator](https://proxystacks.com/en/tools/claude-code-cost-calculator)
- **Claude Code 529 Overloaded / 429 Rate Limit 30s Fallback Guide**: [https://proxystacks.com/en/guides/claude-code-529-429-fallback](https://proxystacks.com/en/guides/claude-code-529-429-fallback)
- **Client Setup Guides**:
  - [Claude Code (`~/.claude/settings.json`)](https://proxystacks.com/en/docs/claude-code)
  - [CC Switch (`ccswitch://v1/import`)](https://proxystacks.com/en/docs/cc-switch)
  - [Claude Code Router (`~/.claude-code-router/config.json`)](https://proxystacks.com/en/docs/claude-code-router)
  - [OpenCode (`opencode.jsonc`)](https://proxystacks.com/en/docs/opencode) · [OpenCode Swarm](https://proxystacks.com/en/docs/opencode-swarm)
  - [OpenAI Codex CLI (`~/.codex/config.toml`)](https://proxystacks.com/en/docs/codex)
  - [Cursor](https://proxystacks.com/en/docs/cursor) · [Cline & Roo Code](https://proxystacks.com/en/docs/cline) · [Kilo Code](https://proxystacks.com/en/docs/kilo-code)
  - [Aider (`.aider.conf.yml`)](https://proxystacks.com/en/docs/aider) · [Zed (`settings.json`)](https://proxystacks.com/en/docs/zed)
- **Machine-Readable Specs**: [`llms.txt`](https://proxystacks.com/llms.txt) · [`llms-full.txt`](https://proxystacks.com/llms-full.txt) · [`openapi.json`](https://proxystacks.com/openapi.json)

## License

MIT © [ProxyStacks](https://proxystacks.com)

---

## Open Benchmark Datasets & Engineering Handbook

- **CERN Zenodo 22-Model Rate & KV-Cache Benchmark Dataset (`CC-BY-4.0`)**: [DOI: `10.5281/zenodo.25042896`](https://doi.org/10.5281/zenodo.25042896) · [8-Slide Architecture Deck (`10.5281/zenodo.25043635`)](https://doi.org/10.5281/zenodo.25043635)
- **4-Chapter Coding Agent LLM Routing Handbook (GitBook + `/llms-full.txt`)**: [coding-agent-llm-routing.gitbook.io](https://coding-agent-llm-routing.gitbook.io/coding-agent-llm-routing-docs)
- **Monthly Engineering Benchmarks (Buttondown HTML Archive)**: [buttondown.com/proxystacks](https://buttondown.com/proxystacks/archive/december-2026-llm-coding-agent-cost-benchmark-3428/)
- **Audio Engineering Notes (Spotify Technical Podcast)**: [Agentic Engineering & LLM Cost Notes](https://open.spotify.com/show/02yIl4W6Q6w4TESzi8BJdA)
