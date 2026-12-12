// A tiny stand-in for Ollama on a random port, so route tests need no model.
import http from 'node:http';

export async function startStubOllama() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const json = body ? JSON.parse(body) : null;
      requests.push({ path: req.url, body: json });
      const send = (value) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
      if (req.url === '/api/chat') return send({ message: { role: 'assistant', content: 'stub reply' }, done: true, done_reason: 'stop' });
      if (req.url === '/api/embed') return send({ embeddings: json.input.map(() => [1, 0, 0]) });
      if (req.url === '/api/tags') return send({ models: [{ name: 'test-model:latest' }, { name: 'test-embed:latest' }] });
      if (req.url === '/api/show') return send({ capabilities: ['completion'] });
      if (req.url === '/api/ps') return send({ models: [] });
      if (req.url === '/api/version') return send({ version: 'stub' });
      res.statusCode = 404;
      return res.end('not found');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
