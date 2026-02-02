import { promises as fs } from 'fs';

async function check() {
  try {
    const ts = parseInt(await fs.readFile('/tmp/health', 'utf8'));
    const age = Date.now() - ts;
    process.exit(age < 60000 ? 0 : 1);
  } catch {
    process.exit(1);
  }
}

check();
