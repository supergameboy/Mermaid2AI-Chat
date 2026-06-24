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

  console.log('=== 测试中文 workspaceRoot: list_views ===');
  const listResult = await client.request(
    {
      method: 'tools/call',
      params: {
        name: 'list_views',
        arguments: { workspaceRoot: WORKSPACE_ROOT },
      },
    },
    CallToolResultSchema
  );
  const listText = listResult.content.find((item) => item.type === 'text')?.text;
  console.log(listText ? JSON.stringify(JSON.parse(listText), null, 2) : listResult);

  console.log('\n=== 测试中文 workspaceRoot: create_view ===');
  const createResult = await client.request(
    {
      method: 'tools/call',
      params: {
        name: 'create_view',
        arguments: {
          workspaceRoot: WORKSPACE_ROOT,
          mermaid: `flowchart TD\n  A[中文节点] --> B[测试]`,
          title: '中文工作区测试视图',
          diagramType: 'flowchart',
        },
      },
    },
    CallToolResultSchema
  );
  const createText = createResult.content.find((item) => item.type === 'text')?.text;
  console.log(createText ? JSON.stringify(JSON.parse(createText), null, 2) : createResult);

  await transport.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
