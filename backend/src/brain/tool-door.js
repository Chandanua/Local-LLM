// MASTER I 1B.4: the door through which Claude Code reaches Jarvis's tools (MCP over http on 127.0.0.1). It runs nothing itself: a call waits here until
// Jarvis's own loop, with all his rules, has decided and answered it. Open only while such a job runs, one new pass for every job.
import http from 'node:http';

const load = async () => {
  const [{ Server }, { StreamableHTTPServerTransport }, types] = await Promise.all([
    import('@modelcontextprotocol/sdk/server/index.js'), import('@modelcontextprotocol/sdk/server/streamableHttp.js'), import('@modelcontextprotocol/sdk/types.js')]);
  return { Server, StreamableHTTPServerTransport, ...types };
};

export function createToolDoor() {
  const guests = new Map(); // pass -> { tools: [{ name, description, inputSchema }], call({ id, name, args }) -> { content: [...] } }
  let server = null; let port = 0; let mcp = null;

  async function serve(req, res) {
    const guest = guests.get(/^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1]);
    if (!guest || req.headers.host !== `127.0.0.1:${port}` || req.url !== '/mcp') { res.writeHead(guest ? 404 : 401).end(); return; }
    const one = new mcp.Server({ name: 'jarvis', version: '1.0.0' }, { capabilities: { tools: {} } });
    one.setRequestHandler(mcp.ListToolsRequestSchema, async () => ({ tools: guest.tools }));
    one.setRequestHandler(mcp.CallToolRequestSchema, async ({ params }) => guest.call({ id: params._meta?.['claudecode/toolUseId'] ?? null, name: params.name, args: params.arguments ?? {} }));
    const transport = new mcp.StreamableHTTPServerTransport({ sessionIdGenerator: undefined }); // every request stands alone
    res.on('close', () => { transport.close(); one.close(); });
    await one.connect(transport);
    await transport.handleRequest(req, res);
  }

  const close = () => { server?.closeAllConnections(); server?.close(); server = null; };
  return {
    // -> the address for this guest
    async let(pass, guest) {
      mcp ??= await load();
      guests.set(pass, guest);
      if (!server) {
        server = http.createServer((req, res) => { serve(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); }); });
        const mine = server;
        await new Promise((ok, bad) => { mine.once('error', bad); mine.listen(0, '127.0.0.1', ok); });
        port = mine.address().port;
      } else if (!server.listening) await new Promise((ok) => { server.once('listening', ok); });
      return `http://127.0.0.1:${port}/mcp`;
    },
    out(pass) { guests.delete(pass); if (!guests.size) close(); },
    close() { guests.clear(); close(); },
    get open() { return server !== null; },
  };
}
