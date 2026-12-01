import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { GitHub } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

const SAMPLE_CHANGELOG = `# @acme/demo-action

## 1.2.30

- Later patch

## 1.2.3-beta.1

- Beta fix

## 1.2.3

### Minor Changes

- Add floating major tag support

## [1.1.0] - 2026-01-15

- Bracketed entry

## 1.0.0

`;

describe('GitHub', () => {
  it('parses owner/repo slugs and HTTPS/SSH remote URLs', () => {
    expect(GitHub.parseRepository('acme/demo-action')).toEqual({
      owner: 'acme',
      repo: 'demo-action',
    });
    expect(GitHub.parseRepository('https://github.com/acme/demo-action.git')).toEqual({
      owner: 'acme',
      repo: 'demo-action',
    });
    expect(GitHub.parseRepository('git+https://github.com/acme/demo-action.git')).toEqual({
      owner: 'acme',
      repo: 'demo-action',
    });
    expect(GitHub.parseRepository('git+ssh://git@github.example.com/acme/demo-action.git')).toEqual(
      {
        owner: 'acme',
        repo: 'demo-action',
      },
    );
    expect(GitHub.parseRepository('git@github.com:acme/demo-action.git')).toEqual({
      owner: 'acme',
      repo: 'demo-action',
    });
    expect(GitHub.parseRepository('ssh://git@github.example.com/acme/demo-action.git')).toEqual({
      owner: 'acme',
      repo: 'demo-action',
    });
    expect(GitHub.parseRepository('/tmp/bare-repo.git')).toBeUndefined();
  });

  it('extracts exact CHANGELOG sections without prefix collisions', async () => {
    expect(GitHub.extractChangelogNotes(SAMPLE_CHANGELOG, '1.2.3')).toBe(
      '### Minor Changes\n\n- Add floating major tag support',
    );
    expect(GitHub.extractChangelogNotes(SAMPLE_CHANGELOG, '1.2.3-beta.1')).toBe('- Beta fix');
    expect(GitHub.extractChangelogNotes(SAMPLE_CHANGELOG, '1.1.0')).toBe('- Bracketed entry');
    expect(GitHub.extractChangelogNotes(SAMPLE_CHANGELOG, '1.0.0')).toBeUndefined();
    expect(GitHub.extractChangelogNotes(SAMPLE_CHANGELOG, '9.9.9')).toBeUndefined();

    const dir = await mkdtemp(path.join(os.tmpdir(), 'ap-changelog-'));
    tempDirs.push(dir);
    expect(await GitHub.readChangelogNotes(dir, '1.2.3')).toBeUndefined();
    await writeFile(
      path.join(dir, 'CHANGELOG.md'),
      SAMPLE_CHANGELOG.replace(/\n/g, '\r\n'),
      'utf8',
    );
    expect(await GitHub.readChangelogNotes(dir, '1.2.30')).toBe('- Later patch');
  });

  it('checks release existence (200/404) and throws on auth/server errors', async () => {
    const repository = { owner: 'acme', repo: 'demo-action' };
    const fetchMock = vi
      .fn<GitHub.FetchFn>()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"message":"Not Found"}', { status: 404 }))
      .mockResolvedValueOnce(new Response('{"message":"Bad credentials"}', { status: 401 }));

    expect(await GitHub.hasRelease('v1.0.0', { repository, token: 'tok', fetch: fetchMock })).toBe(
      true,
    );
    expect(await GitHub.hasRelease('v1.0.1', { repository, token: 'tok', fetch: fetchMock })).toBe(
      false,
    );
    await expect(
      GitHub.hasRelease('v1.0.2', { repository, token: 'bad', fetch: fetchMock }),
    ).rejects.toThrow('failed (401): Bad credentials');
  });

  it('creates releases with notes or generate_release_notes fallback', async () => {
    const repository = { owner: 'acme', repo: 'demo-action' };
    const fetchMock = vi
      .fn<GitHub.FetchFn>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 101,
            tag_name: 'v1.2.0',
            html_url: 'https://github.com/acme/demo-action/releases/tag/v1.2.0',
            prerelease: false,
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 102,
            tag_name: 'v1.3.0-alpha.1',
            html_url: 'https://github.com/acme/demo-action/releases/tag/v1.3.0-alpha.1',
            prerelease: true,
          }),
          { status: 201 },
        ),
      );

    await GitHub.createRelease(
      { tagName: 'v1.2.0', notes: '- Feature', prerelease: false },
      { repository, token: 'tok', apiUrl: 'https://github.example.com/api/v3/', fetch: fetchMock },
    );
    await GitHub.createRelease(
      { tagName: 'v1.3.0-alpha.1', prerelease: true },
      { repository, token: 'tok', fetch: fetchMock },
    );

    const [url1, init1] = fetchMock.mock.calls[0]!;
    expect(url1).toBe('https://github.example.com/api/v3/repos/acme/demo-action/releases');
    expect(JSON.parse(init1?.body as string)).toEqual({
      tag_name: 'v1.2.0',
      name: 'v1.2.0',
      prerelease: false,
      body: '- Feature',
    });

    const [, init2] = fetchMock.mock.calls[1]!;
    expect(JSON.parse(init2?.body as string)).toEqual({
      tag_name: 'v1.3.0-alpha.1',
      name: 'v1.3.0-alpha.1',
      prerelease: true,
      generate_release_notes: true,
    });
  });
});
