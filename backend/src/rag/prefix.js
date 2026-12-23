// P2.9 (book 8.7.3): task prefixes for the embedding model. Applied only to what is sent to the embedder, never to
// the stored chunk text. Keyed on the model name, so switching to nomic-embed-text is a configuration change.
export const PREFIX = {
  embeddinggemma: {
    doc: (text, title) => `title: ${title || 'none'} | text: ${text}`,
    query: (q, kind) => `task: ${kind === 'code' ? 'code retrieval' : kind === 'similar' ? 'sentence similarity' : 'search result'} | query: ${q}`,
  },
  'nomic-embed-text': {
    doc: (text) => `search_document: ${text}`,
    query: (q) => `search_query: ${q}`,
  },
};

const NONE = { doc: (text) => text, query: (q) => q };

// "embeddinggemma:latest" and "embeddinggemma" share prefixes; an unknown model gets the text unchanged.
export function prefixFor(model) {
  const base = String(model || '').split(':')[0].toLowerCase();
  return PREFIX[base] ?? NONE;
}
