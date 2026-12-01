import { describe, expect, it } from 'vite-plus/test';
import packageJson from '../package.json' with { type: 'json' };
import { createCli } from '../src/index.js';

describe('incur CLI', () => {
  it('renders help and version via incur', async () => {
    const cli = createCli();

    let helpOut = '';
    await cli.serve(['--help'], { stdout: (chunk) => (helpOut += chunk), exit: () => {} });
    expect(helpOut).toContain('action-publisher');
    expect(helpOut).toContain('--cwd');
    expect(helpOut).toContain('--remote');
    expect(helpOut).toContain('--major-tag');
    expect(helpOut).toContain('--no-major-tag');
    expect(helpOut).toContain('--github-release');
    expect(helpOut).toContain('--no-github-release');
    expect(helpOut).toContain('--dry-run');

    let versionOut = '';
    await cli.serve(['--version'], { stdout: (chunk) => (versionOut += chunk), exit: () => {} });
    expect(versionOut.trim()).toBe(packageJson.version);
  });
});
