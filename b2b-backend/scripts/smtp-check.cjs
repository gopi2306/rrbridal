/**
 * Run on the live server (same folder as .env):
 *   node scripts/smtp-check.cjs
 * Sends one test message to SMTP_USER so you can see if mail actually leaves AWS.
 */
const path = require('path');
require('dotenv').config({ path: path.join(process.cwd(), '.env') });
const nodemailer = require('nodemailer');

const user = process.env.SMTP_USER?.trim();
const pass = process.env.SMTP_PASS?.trim();
const from = process.env.SMTP_FROM?.trim() || user;
const to = user;

if (!user || !pass) {
  console.error('SMTP_USER / SMTP_PASS missing in .env');
  process.exit(1);
}

const host = process.env.SMTP_HOST?.trim() || 'smtp.hostinger.com';
const configuredPort = Number(process.env.SMTP_PORT ?? 465);
const port = Number.isFinite(configuredPort) && configuredPort > 0 ? configuredPort : 465;
const hosts = host === 'smtp.hostinger.com' ? [host, 'smtp.titan.email'] : [host];
const ports =
  port === 587
    ? [
        { port: 587, secure: false },
        { port: 465, secure: true },
      ]
    : [
        { port, secure: port === 465 ? true : process.env.SMTP_SECURE !== 'false' },
        { port: 587, secure: false },
      ];

let ehlo = 'localhost';
try {
  const raw = process.env.SMTP_EHLO_NAME?.trim() || process.env.B2B_APP_URL?.trim();
  if (raw) ehlo = process.env.SMTP_EHLO_NAME?.trim() || new URL(raw.includes('://') ? raw : `http://${raw}`).hostname;
} catch {
  /* keep localhost */
}

async function main() {
  console.log(`From ${from} -> ${to}`);
  console.log(`EHLO name: ${ehlo} (IPv4 only, TLS 1.2+)`);
  for (const nextHost of hosts) {
    for (const nextPort of ports) {
      const label = `${nextHost}:${nextPort.port}`;
      process.stdout.write(`Trying ${label} ... `);
      const transport = nodemailer.createTransport({
        host: nextHost,
        port: nextPort.port,
        secure: nextPort.secure,
        requireTLS: !nextPort.secure,
        auth: { user, pass },
        family: 4,
        name: ehlo,
        connectionTimeout: 12000,
        greetingTimeout: 12000,
        socketTimeout: 20000,
        tls: { minVersion: 'TLSv1.2', servername: nextHost },
      });
      try {
        await transport.sendMail({
          from,
          to,
          subject: `SMTP check ${label}`,
          text: `Mail left this server via ${label} at ${new Date().toISOString()}`,
        });
        console.log('SENT');
        process.exit(0);
      } catch (error) {
        console.log('FAILED');
        console.log(`  ${error instanceof Error ? error.message : error}`);
      }
    }
  }
  console.error('All SMTP attempts failed. Open AWS security-group outbound TCP 465 and 587, then retry.');
  process.exit(1);
}

main();
