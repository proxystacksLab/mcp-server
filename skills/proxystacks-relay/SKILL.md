---
name: proxystacks-relay
description: Configure and query ProxyStacks Relay MCP server for live 21-model USD/1M token pricing, sticky prompt-cache rates, UTC+8 off-peak windows, workspace balance checks, and secondary cross-family model invocations across Claude Code, OpenCode, Cursor, Codex CLI, and OpenClaw.
---

# ProxyStacks Relay MCP & Coding Agent Configuration

Use `@proxystacks/mcp-server` (`com.proxystacks/relay-mcp`) to inspect real-time per-1M-token USD pricing (including prompt-cache read/write rates and off-peak windows), check prepaid workspace balance, or invoke secondary models over a single API key.

## Quick MCP Setup (`mcpServers`)

Add to `.mcp.json`, `~/.claude.json`, or Cursor MCP settings:

```json
{
  "mcpServers": {
    "proxystacks-relay": {
      "command": "npx",
      "args": ["-y", "@proxystacks/mcp-server"],
      "env": {
        "PROXYSTACKS_API_KEY": "sk-relay-your-key"
      }
    }
  }
}
```

## Client Wire Endpoints

- **OpenAI-compatible endpoint**: `https://proxystacks.com/v1` (`chat/completions`, `responses`, `embeddings`, `models`)
- **Anthropic Messages endpoint**: `https://proxystacks.com/anthropic` (`v1/messages`, `v1/messages/count_tokens`)
- **Machine-readable rate card**: `https://proxystacks.com/public/model-rates`

## References

- [Claude Code & MCP Setup Guide](https://proxystacks.com/en/docs/claude-code)
- [Prompt Cache & Token Cost Calculator](https://proxystacks.com/en/tools/claude-code-cost-calculator)
