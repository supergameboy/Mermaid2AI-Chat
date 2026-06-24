import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';

const SERVER_URL = 'http://localhost:14514/mcp';
const WORKSPACE_ROOT = 'c:/Users/super/Documents/trae_projects/mermaid反向编辑器';

async function main() {
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(new URL(SERVER_URL), {
    requestInit: { headers: {} },
  });

  await client.connect(transport);

  const result = await client.request(
    {
      method: 'tools/call',
      params: {
        name: 'get_input',
        arguments: { workspaceRoot: WORKSPACE_ROOT },
      },
    },
    CallToolResultSchema
  );

  const text = result.content.find((item) => item.type === 'text')?.text;
  console.log(text ? JSON.stringify(JSON.parse(text), null, 2) : result);

  await transport.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
