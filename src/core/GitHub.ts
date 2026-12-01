import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'incur';

const DEFAULT_API_URL = 'https://api.github.com';

const ReleaseResponseSchema = z.object({
  id: z.number(),
  tag_name: z.string(),
  html_url: z.string(),
  prerelease: z.boolean(),
});

const ErrorResponseSchema = z.object({
  message: z.string().optional(),
});

export type Repository = {
  owner: string;
  repo: string;
};

export type FetchFn = typeof globalThis.fetch;

export function parseRepository(input: string): Repository | undefined {
  const trimmed = input.trim().replace(/^git\+/, '');
  if (!trimmed) return undefined;

  const slug = /^([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?$/.exec(trimmed);
  if (slug?.[1] && slug[2]) return { owner: slug[1], repo: slug[2] };

  const scp = /^[^@\s]+@[^:\s]+:([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(trimmed);
  if (scp?.[1] && scp[2]) return { owner: scp[1], repo: scp[2] };

  try {
    const url = new URL(trimmed);
    if (!['https:', 'http:', 'ssh:'].includes(url.protocol)) return undefined;
    const parts = url.pathname
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter(Boolean);
    if (parts.length !== 2) return undefined;
    const owner = parts[0];
    const repo = parts[1]?.replace(/\.git$/, '');
    return owner && repo ? { owner, repo } : undefined;
  } catch {
    return undefined;
  }
}

export function extractChangelogNotes(content: string, version: string): string | undefined {
  const escaped = version.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return undefined;

  const headingRe = new RegExp(`^##\\s+(?:${escaped}|\\[${escaped}\\](?:\\([^)]*\\))?)(?:\\s|$)`);
  const lines = content.split(/\r?\n/);
  const start = lines.findIndex((line) => headingRe.test(line.trim()));
  if (start === -1) return undefined;

  const body: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined || line.startsWith('## ')) break;
    body.push(line);
  }
  return body.join('\n').trim() || undefined;
}

export async function readChangelogNotes(
  cwd: string,
  version: string,
  changelogFile = 'CHANGELOG.md',
): Promise<string | undefined> {
  try {
    return extractChangelogNotes(await readFile(path.join(cwd, changelogFile), 'utf8'), version);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

function apiHeaders(token: string, json = false): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'action-publisher',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function apiError(action: string, response: Response): Promise<Error> {
  let detail = response.statusText || `HTTP ${response.status}`;
  try {
    const parsed = ErrorResponseSchema.safeParse(await response.json());
    if (parsed.success && parsed.data.message) detail = parsed.data.message;
  } catch {
    // Non-JSON error body
  }
  return new Error(`GitHub API ${action} failed (${response.status}): ${detail}`);
}

export async function hasRelease(tagName: string, options: hasRelease.Options): Promise<boolean> {
  const { repository, token, apiUrl = DEFAULT_API_URL, fetch = globalThis.fetch } = options;
  const base = apiUrl.replace(/\/+$/, '');
  const url = `${base}/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.repo)}/releases/tags/${encodeURIComponent(tagName)}`;

  const res = await fetch(url, { method: 'GET', headers: apiHeaders(token) });
  if (res.status === 200) return true;
  if (res.status === 404) return false;
  throw await apiError(`GET release "${tagName}"`, res);
}

export declare namespace hasRelease {
  type Options = {
    repository: Repository;
    token: string;
    apiUrl?: string;
    fetch?: FetchFn;
  };
}

export async function createRelease(
  params: createRelease.Params,
  options: createRelease.Options,
): Promise<createRelease.Result> {
  const { repository, token, apiUrl = DEFAULT_API_URL, fetch = globalThis.fetch } = options;
  const base = apiUrl.replace(/\/+$/, '');
  const url = `${base}/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.repo)}/releases`;

  const payload = {
    tag_name: params.tagName,
    name: params.title ?? params.tagName,
    prerelease: params.prerelease,
    ...(params.notes?.trim() ? { body: params.notes } : { generate_release_notes: true }),
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: apiHeaders(token, true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await apiError(`POST release "${params.tagName}"`, res);

  const data = ReleaseResponseSchema.parse(await res.json());
  return {
    id: data.id,
    tagName: data.tag_name,
    htmlUrl: data.html_url,
    prerelease: data.prerelease,
  };
}

export declare namespace createRelease {
  type Params = {
    tagName: string;
    title?: string;
    notes?: string;
    prerelease: boolean;
  };

  type Options = {
    repository: Repository;
    token: string;
    apiUrl?: string;
    fetch?: FetchFn;
  };

  type Result = {
    id: number;
    tagName: string;
    htmlUrl: string;
    prerelease: boolean;
  };
}
