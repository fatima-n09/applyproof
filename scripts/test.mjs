// On Windows, a shell can report the project as `c:\...` while Vite resolves it as `C:\...`.
// Vitest then loads twice and fails with "failed to find the runner", so start it from the
// path spelled the way it is on disk.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const cwd = realpathSync.native(process.cwd());
const vitest = join(cwd, 'node_modules', 'vitest', 'vitest.mjs');
const { status } = spawnSync(process.execPath, [vitest, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(status ?? 1);
