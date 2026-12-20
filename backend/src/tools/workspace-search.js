// P4.4 item 3: search_workspace { query, k } is the fuzzy search over the indexed workspace (by meaning and by keyword);
// grep stays the precise tool. Read-only. The index is the one the Jobs tab builds; an unindexed workspace gets an
// error the model can read and pass on.
import { z } from 'zod';
import { defineTool, errorResult } from './registry.js';

export function createWorkspaceSearchTool({ search }) {
  return defineTool({
    name: 'search_workspace',
    description: 'Fuzzy search over the indexed workspace (meaning and keywords). Returns the best matching pieces of files with file path and line range. Use grep for an exact string.',
    inputSchema: z.object({
      query: z.string().min(2).max(300).describe('what to look for, in plain words or with an identifier'),
      k: z.number().int().min(1).max(10).optional().describe('how many pieces to return (default 5)'),
    }),
    readOnly: true,
    async execute({ query, k = 5 }, { workspace }) {
      const found = await search({ workspace, query, k });
      if (found === null) return errorResult('NOT_INDEXED', 'This workspace is not indexed yet. The user can index it in the Jobs tab; use grep and read_file meanwhile.');
      return { results: found };
    },
  });
}
