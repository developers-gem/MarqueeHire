// Password policy (NIST SP 800-63B style): length, common/derived passwords, personal & company context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblem, checkNewPassword } from '../../src/server/services/auth.js';

test('length 12–200', () => {
  assert.match(passwordProblem('Short-1!'), /12 characters/);
  assert.match(passwordProblem('x'.repeat(201) + 'Ab1'), /too long/);
  assert.equal(passwordProblem('correct horse battery staple'), null, 'passphrases are allowed (no composition rules)');
});
test('common, repeated and keyboard passwords are refused, including dressed-up variants', () => {
  for (const pw of ['Password2024!', 'P@ssw0rd123456', 'qwertyuiop12', 'aaaaaaaaaaaa', 'abcabcabcabc', '1234567890ab', 'Welcome12345', 'Letmein!2025', 'WexfordWexford1']) {
    assert.ok(passwordProblem(pw), `${pw} should be refused`);
  }
});
test('passwords built from the person or the company are refused', () => {
  assert.ok(passwordProblem('MarqueeHire2025!'));
  assert.ok(passwordProblem('AllInOne-2025!!'));
  assert.ok(passwordProblem('janedoe2025!!', { email: 'janedoe@x.ie', name: 'Jane Doe' }));
  assert.equal(passwordProblem('Lantern-Orchard-Velvet-42', { email: 'jane@x.ie', name: 'Jane Doe' }), null);
});
test('breach check is opt-in (no outbound call by default)', async () => {
  assert.equal(await checkNewPassword('Lantern-Orchard-Velvet-42'), null);
});
