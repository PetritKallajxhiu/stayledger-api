import { randomUUID } from 'node:crypto';

/** Every test file talks to its own database, so files can run in parallel without interfering. */
const base = process.env['MONGODB_TEST_URI'];
if (!base) throw new Error('MONGODB_TEST_URI is not set; the e2e global setup did not run.');
const url = new URL(base);
url.pathname = `/e2e_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
process.env['MONGODB_URI'] = url.toString();
