import test from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import { createTestServer } from './vite.mjs';

test('login keeps gateway errors renderable and preserves account messages', async (t) => {
  const vite = await createTestServer();
  t.after(() => vite.close());
  const { loginErrorMessage } = await vite.ssrLoadModule('/src/api/auth.ts');
  const message = (status, data) =>
    loginErrorMessage(new AxiosError('Request failed', undefined, undefined, undefined, { status, data }));

  assert.match(message(500, { error: { code: '500', message: 'A server error has occurred' } }), /temporarily unavailable/);
  assert.match(message(502, '<html>Bad gateway</html>'), /temporarily unavailable/);
  assert.match(message(401, { error: {} }), /Invalid email or password/);
  assert.equal(message(403, { message: 'Account suspended' }), 'Account suspended');
  assert.equal(message(429, { error: 'Too many attempts' }), 'Too many attempts');
  assert.match(loginErrorMessage(new AxiosError('Network Error')), /connection/);
});

test('login rejects a successful HTML fallback before it can become a session', async (t) => {
  const vite = await createTestServer();
  t.after(() => vite.close());
  const { authApi } = await vite.ssrLoadModule('/src/api/auth.ts');
  const { apiClient } = await vite.ssrLoadModule('/src/api/client.ts');
  const credentials = { email: 'test@example.test', password: 'fixture' };
  t.mock.method(apiClient, 'post', async () => ({ data: '<html></html>' }));
  await assert.rejects(authApi.login(credentials), /Invalid sign-in response/);
  const profile = { user: { id: 'staff', role: 'SUPERVISOR' } };
  apiClient.post.mock.mockImplementation(async () => ({ data: profile }));
  assert.deepEqual(await authApi.login(credentials), profile);
});

test('Quick Fill selects the requested account from the local reset file', async (t) => {
  const vite = await createTestServer();
  t.after(() => vite.close());
  const { passwordForAccount } = await vite.ssrLoadModule('/src/lib/demoAccounts.ts');
  const file = 'Owner\r\nowner@example.test\r\nfirst-pass\r\n\r\nBranch\r\nadmin@example.test\r\nsecond-pass';
  assert.equal(passwordForAccount(file, 'admin@example.test'), 'second-pass');
  assert.equal(passwordForAccount(file, 'Owner@example.test'), 'first-pass');
  assert.equal(passwordForAccount(file, 'absent@example.test'), undefined);
  assert.equal(passwordForAccount('owner@example.test\n', 'owner@example.test'), undefined);
});
