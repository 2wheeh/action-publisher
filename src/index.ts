import { Cli, z } from 'incur';
import packageJson from '../package.json' with { type: 'json' };
import * as Git from './core/Git.js';
import * as GitHub from './core/GitHub.js';
import { publish } from './core/Publish.js';
import * as Semver from './core/Semver.js';

export function createCli(deps: createCli.Deps = {}) {
  return Cli.create('action-publisher', {
    version: packageJson.version,
    description:
      'Idempotent release CLI for GitHub Actions with Changesets: semver tags, floating major tags, and GitHub Releases',
    options: z.object({
      cwd: z.string().default('.').describe('Target package directory'),
      remote: z.string().default('origin').describe('Git remote name'),
      majorTag: z
        .boolean()
        .default(true)
        .describe('Update floating major tag v0/v1/... (disable with --no-major-tag)'),
      githubRelease: z
        .boolean()
        .default(true)
        .describe('Create GitHub Release via REST API (disable with --no-github-release)'),
      dryRun: z.boolean().default(false).describe('Plan actions without pushing or releasing'),
    }),
    env: z.object({
      GITHUB_TOKEN: z.string().optional().describe('GitHub token for creating releases'),
      GH_TOKEN: z.string().optional().describe('Fallback GitHub token'),
      GITHUB_REPOSITORY: z.string().optional().describe('GitHub repository slug (owner/repo)'),
      GITHUB_API_URL: z.string().optional().describe('GitHub API base URL'),
      CHANGESETS_OUTPUT: z.string().optional().describe('Changesets v2 output file path'),
    }),
    async run(c) {
      return publish({
        cwd: c.options.cwd,
        remote: c.options.remote,
        majorTag: c.options.majorTag,
        githubRelease: c.options.githubRelease,
        dryRun: c.options.dryRun,
        env: c.env,
        fetch: deps.fetch,
      });
    },
  });
}

export declare namespace createCli {
  type Deps = {
    fetch?: GitHub.FetchFn;
  };
}

export { Git, GitHub, publish, Semver };
