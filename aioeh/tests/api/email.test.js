// Email: templates render to escaped HTML + text, and SMTP delivery works end to end (against an in-process SMTP sink),
// with failures retried from the outbox.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

const received = [];
let failNext = 0;
const sink = net.createServer((sock) => {
  let data = false; let buf = '';
  sock.write('220 sink ESMTP\r\n');
  sock.on('data', (chunk) => {
    buf += chunk.toString();
    let i;
    while ((i = buf.indexOf('\r\n')) > -1) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data) {
        if (line === '.') { data = false; if (failNext > 0) { failNext--; sock.write('451 try later\r\n'); } else { sock.write('250 queued as T1\r\n'); } }
        else received.at(-1).body += `${line}\n`;
        continue;
      }
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === 'EHLO' || cmd === 'HELO') sock.write('250-sink\r\n250 8BITMIME\r\n');
      else if (cmd === 'MAIL') { received.push({ from: line, to: [], body: '' }); sock.write('250 ok\r\n'); }
      else if (cmd === 'RCPT') { received.at(-1).to.push(line); sock.write('250 ok\r\n'); }
      else if (cmd === 'DATA') { data = true; sock.write('354 go\r\n'); }
      else if (cmd === 'QUIT') { sock.end('221 bye\r\n'); }
      else sock.write('250 ok\r\n');
    }
  });
});
await new Promise((r) => sink.listen(0, '127.0.0.1', r));
process.env.EMAIL_TRANSPORT = 'smtp';
process.env.SMTP_URL = `smtp://127.0.0.1:${sink.address().port}?ignoreTLS=true`;
process.env.EMAIL_FROM = 'All in One Event Hire <bookings@test.local>';
const { startStack, stopStack } = await import('./harness.js');
const email = await import('../../src/server/services/email.js');

let M;
before(async () => ({ M } = await startStack()));
after(async () => { await stopStack(); sink.close(); });
const waitFor = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } return fn(); };

test('templates render escaped HTML and a plain-text part; only http(s) links become buttons', async () => {
  const r = await email.renderEmail('password-reset', { name: '<script>x</script>', link: 'https://admin.test/reset?token=abc', minutes: 30 }, 'Reset');
  assert.doesNotMatch(r.html, /<script>x/);
  assert.match(r.html, /&lt;script&gt;/);
  assert.match(r.html, /href="https:\/\/admin\.test\/reset\?token=abc"/);
  assert.match(r.text, /Choose a new password: https:\/\/admin\.test\/reset\?token=abc/);
  const bad = await email.renderEmail('payment-request', { name: 'A', link: 'javascript:alert(1)', amount: '€1.00', reference: 'R' }, 'x');
  assert.doesNotMatch(bad.html, /javascript:/);
});

test('SMTP delivery: message reaches the server and the outbox records it as sent', async () => {
  await email.sendEmail({ to: 'customer@example.com', template: 'payment-receipt', subject: 'Payment received — €10.00', data: { reference: 'AIO123', amount: '€10.00' } });
  const rec = await waitFor(() => M.Outbox.findOne({ template: 'payment-receipt', status: 'sent' }).lean());
  assert.ok(rec, 'outbox marked sent');
  assert.equal(rec.providerId?.length > 0, true);
  const msg = received.find((m) => m.to.some((t) => t.includes('customer@example.com')));
  assert.ok(msg, 'SMTP server received the message');
  assert.match(msg.body, /Subject: =\?UTF-8\?Q\?Payment_received/);
  assert.match(msg.body, /AIO123/);
  assert.match(msg.body, /text\/plain/);
  assert.match(msg.body, /text\/html/);
});

test('a temporary SMTP failure is retried from the outbox', async () => {
  failNext = 1;
  await email.sendEmail({ to: 'retry@example.com', template: 'enquiry-autoresponder', subject: 'Thanks', data: { name: 'R', number: 'ENQ-1' } });
  const failed = await waitFor(() => M.Outbox.findOne({ to: 'retry@example.com', status: 'retry' }).lean());
  assert.ok(failed, 'marked for retry');
  assert.equal(failed.attempts, 1);
  await M.Outbox.updateOne({ _id: failed._id }, { $set: { nextAttemptAt: new Date(0) } });
  assert.equal(await email.retryOutbox(), 1);
  const sent = await M.Outbox.findById(failed._id).lean();
  assert.equal(sent.status, 'sent');
  assert.equal(sent.attempts, 2);
});

test('transport verification succeeds against the server', async () => {
  assert.deepEqual(await email.verifyEmailTransport(), { transport: 'smtp', ok: true });
});
