import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { createCli, Git, type GitHub, publish } from '../src/index.js';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd });
  return stdout.trim();
}

async function createGitHarness(initialVersion = '0.1.0') {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ap-e2e-'));
  tempDirs.push(root);

  const remoteDir = path.join(root, 'remote.git');
  const workDir = path.join(root, 'work');

  await git(['init', '--bare', '-b', 'main', remoteDir], root);
  await git(['clone', remoteDir, workDir], root);
  await git(['config', 'user.email', 'ci@acme.test'], workDir);
  await git(['config', 'user.name', 'Acme CI'], workDir);
  await git(['config', 'commit.gpgSign', 'false'], workDir);
  await git(['config', 'tag.gpgSign', 'false'], workDir);

  async function setVersion(version: string, changelog?: string): Promise<string> {
    await writeFile(
      path.join(workDir, 'package.json'),
      JSON.stringify({ name: '@acme/demo-action', version, private: true }, null, 2),
      'utf8',
    );
    if (changelog !== undefined) {
      await writeFile(path.join(workDir, 'CHANGELOG.md'), changelog, 'utf8');
    }
    await git(['add', '.'], workDir);
    await git(['commit', '-m', `chore(release): ${version}`], workDir);
    await git(['push', 'origin', 'HEAD:main'], workDir);
    return git(['rev-parse', 'HEAD'], workDir);
  }

  await setVersion(initialVersion);
  return { remoteDir, workDir, setVersion };
}

function createFakeGitHubApi() {
  const releases = new Map<
    string,
    {
      id: number;
      tag_name: string;
      body?: string;
      generate_release_notes?: boolean;
      prerelease: boolean;
    }
  >();
  let nextId = 1;
  const calls: Array<{ method: string; url: string }> = [];

  const fetchMock: GitHub.FetchFn = async (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    const body =
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    calls.push({ method, url });

    const getMatch = /\/repos\/[^/]+\/[^/]+\/releases\/tags\/([^/]+)$/.exec(url);
    if (method === 'GET' && getMatch?.[1]) {
      const existing = releases.get(decodeURIComponent(getMatch[1]));
      if (existing) {
        return new Response(
          JSON.stringify({
            id: existing.id,
            tag_name: existing.tag_name,
            html_url: `https://github.com/acme/demo-action/releases/tag/${existing.tag_name}`,
            prerelease: existing.prerelease,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }

    if (method === 'POST' && /\/repos\/[^/]+\/[^/]+\/releases$/.exec(url) && body) {
      const tag = typeof body.tag_name === 'string' ? body.tag_name : '';
      const record = {
        id: nextId++,
        tag_name: tag,
        body: typeof body.body === 'string' ? body.body : undefined,
        generate_release_notes:
          typeof body.generate_release_notes === 'boolean'
            ? body.generate_release_notes
            : undefined,
        prerelease: Boolean(body.prerelease),
      };
      releases.set(tag, record);
      return new Response(
        JSON.stringify({
          id: record.id,
          tag_name: record.tag_name,
          html_url: `https://github.com/acme/demo-action/releases/tag/${record.tag_name}`,
          prerelease: record.prerelease,
        }),
        { status: 201 },
      );
    }

    return new Response(JSON.stringify({ message: 'Unexpected route' }), { status: 500 });
  };

  return { fetchMock, releases, calls };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('publish integration', () => {
  it('creates annotated tag, updates floating major tag, and creates Release via CLI', async () => {
    const harness = await createGitHarness('0.1.0');
    const sha010 = await harness.setVersion(
      '0.1.0',
      '# @acme/demo-action\n\n## 0.1.0\n\n### Minor Changes\n\n- First release\n',
    );
    const api = createFakeGitHubApi();
    const cli = createCli({ fetch: api.fetchMock });

    let stdout = '';
    await cli.serve(['--cwd', harness.workDir], {
      env: { GITHUB_TOKEN: 'ghs_test', GITHUB_REPOSITORY: 'acme/demo-action' },
      stdout: (chunk) => (stdout += chunk),
      exit: () => {},
    });

    expect(stdout).toContain('tag: v0.1.0');
    expect(stdout).not.toContain('New tag:');
    expect(await git(['cat-file', '-t', 'refs/tags/v0.1.0'], harness.remoteDir)).toBe('tag');
    expect(await Git.getRemoteTagCommitSha('v0.1.0', { cwd: harness.workDir })).toBe(sha010);
    expect(await Git.getRemoteTagCommitSha('v0', { cwd: harness.workDir })).toBe(sha010);
    expect(api.releases.get('v0.1.0')?.body).toBe('### Minor Changes\n\n- First release');

    // Re-running on same version is a no-op
    let jsonOut = '';
    await cli.serve(['--cwd', harness.workDir, '--json'], {
      env: { GITHUB_TOKEN: 'ghs_test', GITHUB_REPOSITORY: 'acme/demo-action' },
      stdout: (chunk) => (jsonOut += chunk),
      exit: () => {},
    });

    const parsed = JSON.parse(jsonOut) as publish.Result;
    expect(parsed.versionTag.status).toBe('skipped');
    expect(parsed.majorTag).toEqual({
      status: 'skipped',
      tag: 'v0',
      reason: 'up-to-date',
      commitSha: sha010,
    });
    expect(parsed.release).toEqual({ status: 'skipped', reason: 'already-exists', tag: 'v0.1.0' });
  });

  it('advances floating major tag on newer stable release and protects it on prerelease', async () => {
    const harness = await createGitHarness('0.1.0');
    const api = createFakeGitHubApi();
    const base = {
      cwd: harness.workDir,
      repository: 'acme/demo-action',
      token: 'ghs_test',
      fetch: api.fetchMock,
    };

    await publish(base);

    const sha020 = await harness.setVersion('0.2.0');
    const stableResult = await publish(base);
    expect(stableResult.majorTag).toEqual({
      status: 'updated',
      tag: 'v0',
      targetTag: 'v0.2.0',
      commitSha: sha020,
    });

    const shaAlpha = await harness.setVersion('0.3.0-alpha.1');
    const alphaResult = await publish(base);
    expect(alphaResult.majorTag).toEqual({ status: 'skipped', reason: 'prerelease' });
    expect(alphaResult.release).toEqual({
      status: 'created',
      tag: 'v0.3.0-alpha.1',
      htmlUrl: 'https://github.com/acme/demo-action/releases/tag/v0.3.0-alpha.1',
      prerelease: true,
      notesSource: 'generated',
    });
    expect(await Git.getRemoteTagCommitSha('v0.3.0-alpha.1', { cwd: harness.workDir })).toBe(
      shaAlpha,
    );
    expect(await Git.getRemoteTagCommitSha('v0', { cwd: harness.workDir })).toBe(sha020);
  });

  it('protects floating major tag when releasing an older backport version', async () => {
    const harness = await createGitHarness('1.2.0');
    const sha120 = await git(['rev-parse', 'HEAD'], harness.workDir);
    const api = createFakeGitHubApi();

    await publish({
      cwd: harness.workDir,
      repository: 'acme/demo-action',
      token: 'ghs_test',
      fetch: api.fetchMock,
    });

    await harness.setVersion('1.1.5');
    const backport = await publish({
      cwd: harness.workDir,
      repository: 'acme/demo-action',
      token: 'ghs_test',
      fetch: api.fetchMock,
    });

    expect(backport.versionTag.status).toBe('created');
    expect(backport.majorTag).toEqual({
      status: 'skipped',
      tag: 'v1',
      reason: 'not-latest',
      latestTag: 'v1.2.0',
    });
    expect(await Git.getRemoteTagCommitSha('v1', { cwd: harness.workDir })).toBe(sha120);
  });

  it('recovers idempotently from partial failures across all 3 stages', async () => {
    const harness = await createGitHarness('1.0.0');
    const sha100 = await git(['rev-parse', 'HEAD'], harness.workDir);
    const api = createFakeGitHubApi();

    // Stage 1 already succeeded remotely, local tag missing; stages 2 and 3 not yet done
    await git(['tag', '-a', 'v1.0.0', '-m', 'v1.0.0'], harness.workDir);
    await git(['push', 'origin', 'refs/tags/v1.0.0'], harness.workDir);
    await git(['tag', '-d', 'v1.0.0'], harness.workDir);

    const step1 = await publish({ cwd: harness.workDir, githubRelease: false });
    expect(step1.versionTag).toEqual({ status: 'skipped', tag: 'v1.0.0', commitSha: sha100 });
    expect(step1.majorTag).toEqual({
      status: 'updated',
      tag: 'v1',
      targetTag: 'v1.0.0',
      commitSha: sha100,
    });

    const step2 = await publish({
      cwd: harness.workDir,
      repository: 'acme/demo-action',
      token: 'ghs_test',
      fetch: api.fetchMock,
    });
    expect(step2.versionTag.status).toBe('skipped');
    expect(step2.majorTag).toEqual({
      status: 'skipped',
      tag: 'v1',
      reason: 'up-to-date',
      commitSha: sha100,
    });
    expect(step2.release.status).toBe('created');
  });

  it('supports --dry-run, --no-major-tag, --no-github-release, and custom --remote via incur CLI', async () => {
    const harness = await createGitHarness('2.0.0');
    await git(['remote', 'rename', 'origin', 'upstream'], harness.workDir);
    const api = createFakeGitHubApi();
    const cli = createCli({ fetch: api.fetchMock });

    // Dry run plans without mutating remote or calling POST
    let dryOut = '';
    await cli.serve(['--cwd', harness.workDir, '--remote', 'upstream', '--dry-run', '--json'], {
      env: { GITHUB_TOKEN: 'ghs_test', GITHUB_REPOSITORY: 'acme/demo-action' },
      stdout: (chunk) => (dryOut += chunk),
      exit: () => {},
    });

    const dry = JSON.parse(dryOut) as publish.Result;
    expect(dry.versionTag.status).toBe('planned');
    expect(dry.majorTag.status).toBe('planned');
    expect(dry.release.status).toBe('planned');
    expect(api.calls.some((c) => c.method === 'POST')).toBe(false);
    expect(
      await Git.getRemoteTagCommitSha('v2.0.0', { cwd: harness.workDir, remote: 'upstream' }),
    ).toBeUndefined();

    // Real run with --no-major-tag and --no-github-release
    let runOut = '';
    await cli.serve(
      [
        '--cwd',
        harness.workDir,
        '--remote',
        'upstream',
        '--no-major-tag',
        '--no-github-release',
        '--json',
      ],
      {
        env: {},
        stdout: (chunk) => (runOut += chunk),
        exit: () => {},
      },
    );

    const actual = JSON.parse(runOut) as publish.Result;
    expect(actual.versionTag.status).toBe('created');
    expect(actual.majorTag).toEqual({ status: 'disabled' });
    expect(actual.release).toEqual({ status: 'disabled' });
    expect(
      await Git.getRemoteTagCommitSha('v2.0.0', { cwd: harness.workDir, remote: 'upstream' }),
    ).toBeDefined();
    expect(
      await Git.getRemoteTagCommitSha('v2', { cwd: harness.workDir, remote: 'upstream' }),
    ).toBeUndefined();
  });

  it('touches CHANGESETS_OUTPUT non-destructively when set, and skips it on dry-run', async () => {
    const harness = await createGitHarness('0.5.0');
    const outputFile = path.join(harness.workDir, '.tmp', 'changesets-output.ndjson');
    const cli = createCli();

    // Dry-run does not create the file
    await cli.serve(['--cwd', harness.workDir, '--no-github-release', '--dry-run', '--json'], {
      env: { CHANGESETS_OUTPUT: outputFile },
      stdout: () => {},
      exit: () => {},
    });
    await expect(access(outputFile)).rejects.toThrow();

    // Real run creates an empty file so changesets/action@v2 reads [] without warning
    await cli.serve(['--cwd', harness.workDir, '--no-github-release', '--json'], {
      env: { CHANGESETS_OUTPUT: outputFile },
      stdout: () => {},
      exit: () => {},
    });
    expect(await readFile(outputFile, 'utf8')).toBe('');

    // Preserves any existing content if another tool wrote to CHANGESETS_OUTPUT
    await writeFile(
      outputFile,
      '{"packageName":"@acme/other","tag":"@acme/other@1.0.0"}\n',
      'utf8',
    );
    await cli.serve(['--cwd', harness.workDir, '--no-github-release', '--json'], {
      env: { CHANGESETS_OUTPUT: outputFile },
      stdout: () => {},
      exit: () => {},
    });
    expect(await readFile(outputFile, 'utf8')).toBe(
      '{"packageName":"@acme/other","tag":"@acme/other@1.0.0"}\n',
    );
  });
});
