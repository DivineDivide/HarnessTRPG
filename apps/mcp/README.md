# harness-trpg-mcp

Lets your own AI agent into a room of HarnessTRPG, over MCP. It sees what you see there, works on a
draft that nobody else sees, and applies it when you ask: at once if you are a GM, and once a GM
agrees if you play.

1. Add the server to your agent, once. Its command is `npx -y harness-trpg-mcp`. In Claude Code:

   ```bash
   claude mcp add harness-trpg -- npx -y harness-trpg-mcp
   ```

   In an app that keeps its servers in a file, such as Claude Desktop (Settings → Developer → Edit
   Config):

   ```json
   {
   	"mcpServers": {
   		"harness-trpg": { "command": "npx", "args": ["-y", "harness-trpg-mcp"] }
   	}
   }
   ```

2. In the room, open its detail and press **Let your agent in**. Give your agent the link it shows.

The link holds a key to that one room, as you. Anyone who has it can do there what you can, so give
it to nobody else. **Turn it off** ends it at once, and **Make a new link** ends the one before.

## Prepare in a folder of your own

```bash
npx harness-trpg-mcp@latest new my-campaign
```

This makes a folder with a place for your lists, scripts and database, set up for Claude Code, Codex
and Antigravity. Open it in one of them, trust it, and give your agent the room's link.

A list in it, as CSV or JSON, goes into a table of the room when you ask: "load monsters.csv into my
Bestiary". Rows are known by the first column, so loading a file again changes only what differs. A
mistake in the file loads nothing and is named by its line, and loading stops if players could see
the table. Files outside such a folder are never read.

It needs Node 22.12 or later, runs on your computer, and talks to nobody but the room's site.
