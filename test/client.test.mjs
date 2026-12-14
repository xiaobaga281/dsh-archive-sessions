import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);

test('the client injects the session catalog and refreshes it after delete', async () => {
  const manifest = JSON.parse(await fs.readFile(new URL('package.json', root), 'utf8'));
  assert.ok(
    manifest.dsh.client.inject.includes('@deepseek-ai/dsh-api-session-controller'),
    'the Client bundle must load the official Session Controller before this page',
  );

  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /inject: \['slots', 'locale', 'sessions'\]/);
  assert.match(source, /const refreshSessions = \(\) => ctx\.sessions\.refresh\(\);/);
  assert.match(
    source,
    /if \(route === 'delete'\) \{[\s\S]*?await refreshSessions\(\);/,
    'a delete must refresh the sidebar session catalog, not just this page',
  );
});
