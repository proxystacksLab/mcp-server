---
name: proxystacks-relay
description: Read-only guide for auditing LLM prompt-cache hit ratios, calculating cached vs uncached per-1M-token USD spend, and comparing subscription vs pay-per-token coding agent workloads.
---

# LLM Prompt Cache & Coding Agent Token Cost Modeling

Use this read-only reference when estimating monthly token spend or diagnosing prompt-cache misses in coding agent sessions (Claude Code, OpenCode, Codex CLI, Cursor, and OpenClaw).

## Scope & Safety Boundaries

- **Read-only calculation & diagnostics**: Do not read, modify, or transmit any user API keys, environment secrets, or global system/agent configuration files.
- **Public pricing data only**: When comparing current per-1M-token USD rates (uncached input, cache write, cache read, output, and off-peak windows), consult published documentation or keyless public rate-card specifications without sending workspace code or credentials.

## 1. Auditing Effective Prompt Cache Hit Rate

Across multi-turn repository sessions, static context (system instructions, project rules, and tool schemas) typically accounts for `80%–92%` of total input tokens:

1. Inspect usage metadata returned by OpenAI-compatible (`usage.prompt_tokens_details.cached_tokens`) or Anthropic Messages (`usage.cache_read_input_tokens`) responses from Turn 2 onward.
2. Compute effective cache hit ratio:
   `cache_hit_ratio = cached_input_tokens / total_input_tokens`
3. If `cache_hit_ratio < 0.80` on a single-repository session, check for volatile per-second timestamps at token index `0` of the system prompt or upstream load-balancer hops that invalidate cluster-local KV prefixes.

## 2. Monthly Coding Workload Cost Formula

Given monthly input volume `I` (in millions of tokens), output volume `O` (in millions of tokens), cache hit ratio `h` (`0.0–0.95`), uncached input rate `R_in`, cache-read rate `R_cache`, and output rate `R_out`:

```text
Monthly_USD = I * (1 - h) * R_in + I * h * R_cache + O * R_out
```

Separate high-reasoning architectural planning models from lightweight background tasks (session title generation, file indexing, and scheduled heartbeats) to keep primary prompt caches contiguous and reduce total spend.

## References

- [Interactive Claude Code & OpenCode Prompt Cache Cost Calculator](https://proxystacks.com/en/tools/claude-code-cost-calculator)
- [Claude Code & OpenCode Documentation Reference](https://proxystacks.com/en/docs/claude-code)
