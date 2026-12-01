import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'incur';
import * as Git from './Git.js';
import * as GitHub from './GitHub.js';
import * as Semver from './Semver.js';

const PackageJsonSchema = z.object({
  version: z.string().trim().min(1),
});

async function readVersion(cwd: string): Promise<string> {
  const pkgPath = path.join(cwd, 'package.json');
  const raw = await readFile(pkgPath, 'utf8');
  const parsed = PackageJsonSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    throw new Error(`Missing or invalid "version" in ${pkgPath}`);
  }
  return parsed.data.version;
}

/**
 * Reconciles all 3 release stages idempotently:
 * 1. Annotated SemVer tag (`vX.Y.Z`)
 * 2. Floating major tag (`v0`, `v1`, ...) when latest stable in that major
 * 3. GitHub Release from `CHANGELOG.md` (or auto-generated notes)
 */
export async function publish(options: publish.Options = {}): Promise<publish.Result> {
  const cwd = path.resolve(options.cwd ?? '.');
  const remote = options.remote ?? 'origin';
  const enableMajorTag = options.majorTag ?? true;
  const enableGitHubRelease = options.githubRelease ?? true;
  const dryRun = options.dryRun ?? false;
  const env = options.env ?? process.env;

  const version = await readVersion(cwd);
  const semver = Semver.parse(version);
  if (!semver) {
    throw new Error(`Invalid SemVer version "${version}" in ${path.join(cwd, 'package.json')}`);
  }

  const tag = Semver.formatTag(semver.raw);

  // 1. Version tag
  const existingSha = await Git.getRemoteTagCommitSha(tag, { cwd, remote });
  let tagCommitSha: string;
  let versionTag: publish.VersionTagResult;

  if (existingSha) {
    tagCommitSha = existingSha;
    versionTag = { status: 'skipped', tag, commitSha: existingSha };
  } else if (dryRun) {
    tagCommitSha = await Git.getHeadCommitSha(cwd);
    versionTag = { status: 'planned', tag, commitSha: tagCommitSha };
  } else {
    tagCommitSha = await Git.createAndPushTag(tag, { cwd, remote });
    versionTag = { status: 'created', tag, commitSha: tagCommitSha };
  }

  // 2. Floating major tag
  let majorTag: publish.MajorTagResult;
  const stable = Semver.parseStable(tag);

  if (!enableMajorTag) {
    majorTag = { status: 'disabled' };
  } else if (!stable) {
    majorTag = { status: 'skipped', reason: 'prerelease' };
  } else {
    const major = Semver.majorTag(stable);
    const candidates = new Set(await Git.listRemoteStableTags(major, { cwd, remote }));
    candidates.add(tag);

    const latest = [...candidates]
      .map((candidate) => ({ tag: candidate, semver: Semver.parseStable(candidate)! }))
      .sort((a, b) => Semver.compareStable(a.semver, b.semver))
      .at(-1)?.tag;

    if (latest !== tag) {
      majorTag = { status: 'skipped', tag: major, reason: 'not-latest', latestTag: latest };
    } else {
      const currentMajorSha = await Git.getRemoteTagCommitSha(major, { cwd, remote });
      if (currentMajorSha === tagCommitSha) {
        majorTag = { status: 'skipped', tag: major, reason: 'up-to-date', commitSha: tagCommitSha };
      } else if (dryRun) {
        majorTag = { status: 'planned', tag: major, targetTag: tag, commitSha: tagCommitSha };
      } else {
        await Git.updateFloatingMajorTag(major, tag, { cwd, remote });
        majorTag = { status: 'updated', tag: major, targetTag: tag, commitSha: tagCommitSha };
      }
    }
  }

  // 3. GitHub Release
  let release: publish.ReleaseResult;

  if (!enableGitHubRelease) {
    release = { status: 'disabled' };
  } else {
    const token = options.token?.trim() || env.GITHUB_TOKEN?.trim() || env.GH_TOKEN?.trim();
    if (!token) {
      release = { status: 'skipped', reason: 'missing-token' };
    } else {
      const repoInput =
        options.repository?.trim() ||
        env.GITHUB_REPOSITORY?.trim() ||
        (await Git.getRemoteUrl({ cwd, remote }));

      const repository = repoInput ? GitHub.parseRepository(repoInput) : undefined;
      if (!repository) {
        throw new Error(
          `Unable to resolve GitHub repository from GITHUB_REPOSITORY or remote "${remote}".`,
        );
      }

      const apiUrl = options.apiUrl?.trim() || env.GITHUB_API_URL?.trim() || undefined;
      const exists = await GitHub.hasRelease(tag, {
        repository,
        token,
        apiUrl,
        fetch: options.fetch,
      });

      if (exists) {
        release = { status: 'skipped', reason: 'already-exists', tag };
      } else {
        const notes = await GitHub.readChangelogNotes(cwd, semver.raw, options.changelogFile);
        const notesSource = notes ? 'changelog' : 'generated';

        if (dryRun) {
          release = { status: 'planned', tag, prerelease: semver.isPrerelease, notesSource };
        } else {
          const created = await GitHub.createRelease(
            { tagName: tag, title: tag, notes, prerelease: semver.isPrerelease },
            { repository, token, apiUrl, fetch: options.fetch },
          );
          release = {
            status: 'created',
            tag,
            htmlUrl: created.htmlUrl,
            prerelease: created.prerelease,
            notesSource,
          };
        }
      }
    }
  }

  const changesetsOutput = env.CHANGESETS_OUTPUT?.trim();
  if (!dryRun && changesetsOutput) {
    await mkdir(path.dirname(changesetsOutput), { recursive: true });
    await appendFile(changesetsOutput, '', 'utf8');
  }

  return { version: semver.raw, tag, dryRun, versionTag, majorTag, release };
}

export declare namespace publish {
  type Options = {
    cwd?: string;
    remote?: string;
    majorTag?: boolean;
    githubRelease?: boolean;
    dryRun?: boolean;
    changelogFile?: string;
    token?: string;
    repository?: string;
    apiUrl?: string;
    env?: Record<string, string | undefined>;
    fetch?: GitHub.FetchFn;
  };

  type VersionTagResult =
    | { status: 'created'; tag: string; commitSha: string }
    | { status: 'skipped'; tag: string; commitSha: string }
    | { status: 'planned'; tag: string; commitSha: string };

  type MajorTagResult =
    | { status: 'disabled' }
    | { status: 'skipped'; reason: 'prerelease' }
    | { status: 'skipped'; tag: string; reason: 'not-latest'; latestTag: string | undefined }
    | { status: 'skipped'; tag: string; reason: 'up-to-date'; commitSha: string }
    | { status: 'planned'; tag: string; targetTag: string; commitSha: string }
    | { status: 'updated'; tag: string; targetTag: string; commitSha: string };

  type ReleaseResult =
    | { status: 'disabled' }
    | { status: 'skipped'; reason: 'missing-token' }
    | { status: 'skipped'; reason: 'already-exists'; tag: string }
    | {
        status: 'planned';
        tag: string;
        prerelease: boolean;
        notesSource: 'changelog' | 'generated';
      }
    | {
        status: 'created';
        tag: string;
        htmlUrl: string;
        prerelease: boolean;
        notesSource: 'changelog' | 'generated';
      };

  type Result = {
    version: string;
    tag: string;
    dryRun: boolean;
    versionTag: VersionTagResult;
    majorTag: MajorTagResult;
    release: ReleaseResult;
  };
}
