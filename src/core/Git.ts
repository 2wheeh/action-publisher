import { execFile } from 'node:child_process';
import * as Semver from './Semver.js';

type GitOptions = {
  cwd: string;
  remote?: string;
};

function runGit(
  args: readonly string[],
  cwd: string,
  allowFailure = false,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      [...args],
      { cwd, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ exitCode: 0, stdout, stderr });
          return;
        }
        const exitCode = typeof err.code === 'number' ? err.code : 1;
        if (allowFailure) {
          resolve({ exitCode, stdout, stderr });
          return;
        }
        reject(
          new Error(
            `git ${args.join(' ')} failed (exit ${exitCode}): ${stderr.trim() || stdout.trim() || err.message}`,
          ),
        );
      },
    );
  });
}

export async function getRemoteTagCommitSha(
  tagName: string,
  options: getRemoteTagCommitSha.Options,
): Promise<string | undefined> {
  const { cwd, remote = 'origin' } = options;
  const { stdout } = await runGit(
    ['ls-remote', '--tags', remote, `refs/tags/${tagName}`, `refs/tags/${tagName}^{}`],
    cwd,
  );
  const lines = stdout
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.trim().split(/\s+/));

  const peeled = lines.find(([, ref]) => ref === `refs/tags/${tagName}^{}`);
  const direct = lines.find(([, ref]) => ref === `refs/tags/${tagName}`);
  return peeled?.[0] ?? direct?.[0];
}

export declare namespace getRemoteTagCommitSha {
  type Options = GitOptions;
}

export async function listRemoteStableTags(
  majorTag: string,
  options: listRemoteStableTags.Options,
): Promise<string[]> {
  const { cwd, remote = 'origin' } = options;
  const { stdout } = await runGit(
    ['ls-remote', '--tags', '--refs', remote, `refs/tags/${majorTag}.*.*`],
    cwd,
  );
  if (stdout.trim().length === 0) return [];

  return stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/)[1])
    .filter((ref): ref is string => typeof ref === 'string' && ref.startsWith('refs/tags/'))
    .map((ref) => ref.slice('refs/tags/'.length))
    .filter((tag) => Semver.parseStable(tag) !== undefined);
}

export declare namespace listRemoteStableTags {
  type Options = GitOptions;
}

export async function getHeadCommitSha(cwd: string): Promise<string> {
  const { stdout } = await runGit(['rev-parse', 'HEAD'], cwd);
  return stdout.trim();
}

export async function getRemoteUrl(options: getRemoteUrl.Options): Promise<string | undefined> {
  const { cwd, remote = 'origin' } = options;
  const res = await runGit(['remote', 'get-url', remote], cwd, true);
  if (res.exitCode !== 0) return undefined;
  return res.stdout.trim() || undefined;
}

export declare namespace getRemoteUrl {
  type Options = GitOptions;
}

export async function createAndPushTag(
  tagName: string,
  options: createAndPushTag.Options,
): Promise<string> {
  const { cwd, remote = 'origin', message = tagName } = options;
  await runGit(['tag', '-af', tagName, '-m', message], cwd);
  await runGit(['push', remote, `refs/tags/${tagName}`], cwd);
  return getHeadCommitSha(cwd);
}

export declare namespace createAndPushTag {
  type Options = GitOptions & { message?: string };
}

export async function updateFloatingMajorTag(
  majorTag: string,
  sourceTag: string,
  options: updateFloatingMajorTag.Options,
): Promise<void> {
  const { cwd, remote = 'origin' } = options;
  await runGit(
    ['fetch', '--no-tags', remote, `refs/tags/${sourceTag}:refs/tags/${sourceTag}`, '--force'],
    cwd,
  );
  await runGit(
    ['-c', 'tag.gpgSign=false', 'tag', '-f', majorTag, `refs/tags/${sourceTag}^{commit}`],
    cwd,
  );
  await runGit(['push', remote, `refs/tags/${majorTag}`, '--force'], cwd);
}

export declare namespace updateFloatingMajorTag {
  type Options = GitOptions;
}
