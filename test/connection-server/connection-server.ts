import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import path from 'node:path';

const SCRIPT_DIR = path.join(__dirname, '../../q');

/** The q binary to test with. Set Q_BIN when `q` is not on the PATH. */
function findQ(): string | null {
  const candidates = process.env.Q_BIN
    ? [process.env.Q_BIN]
    : (process.env.PATH ?? '')
        .split(path.delimiter)
        .map((dir) => path.join(dir, 'q'));
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  if (process.env.Q_BIN) {
    throw new Error(`Q_BIN is not an executable file: ${process.env.Q_BIN}`);
  }
  return null;
}

const Q = findQ();

export const HOST = '127.0.0.1';
export const PORT = 5001;

// For starting/stopping Kdb+/Q server to test connections
// Adapted from mongoose connection_server.js:
// https://github.com/Automattic/mongoose/blob/master/test/connection_server.js
class Server {
  #process: ChildProcess | null = null;

  constructor(readonly binary: string) {}

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const q = spawn(this.binary, ['-p', `${HOST}:${PORT}`], {
        cwd: SCRIPT_DIR,
      });
      this.#process = q;

      let output = '';
      const collect = (data: Buffer) => {
        output += data.toString();
        if (output.includes('cheetah ready')) {
          resolve();
        }
      };
      q.stdout.on('data', collect);
      q.stderr.on('data', collect);
      q.on('error', reject);
      q.on('exit', (code) =>
        reject(new Error(`q stopped with code ${code}: ${output}`))
      );

      q.stdin.write('\\l cheetah.q\n-1"cheetah ready";\n');
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.#process || this.#process.exitCode !== null) {
        return resolve();
      }
      this.#process.once('exit', () => resolve());
      this.#process.kill();
    });
  }
}

/**
 * A `describe` with a fresh q process behind it. Skipped, and reported as
 * pending, when there is no q binary.
 */
export function describeWithQ(title: string, tests: () => void): void {
  if (!Q) {
    describe.skip(`${title} (needs q)`, tests);
    return;
  }
  describe(title, function () {
    const server = new Server(Q);
    this.timeout(10_000);
    before(() => server.start());
    after(() => server.stop());
    tests();
  });
}
