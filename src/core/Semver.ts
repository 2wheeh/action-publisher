const SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const STABLE_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export type Parsed = {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  prerelease?: string;
  build?: string;
  isPrerelease: boolean;
};

export type Stable = {
  raw: string;
  major: number;
  minor: number;
  patch: number;
};

export function parse(input: string): Parsed | undefined {
  const trimmed = input.trim();
  const match = SEMVER_RE.exec(trimmed);
  if (!match) return undefined;

  return {
    raw: trimmed.startsWith('v') ? trimmed.slice(1) : trimmed,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4],
    build: match[5],
    isPrerelease: match[4] !== undefined,
  };
}

export function parseStable(input: string): Stable | undefined {
  const trimmed = input.trim();
  const match = STABLE_RE.exec(trimmed);
  if (!match) return undefined;

  return {
    raw: trimmed.startsWith('v') ? trimmed.slice(1) : trimmed,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function compareStable(a: Stable, b: Stable): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

export function formatTag(version: string): string {
  const trimmed = version.trim();
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
}

export function majorTag(version: Pick<Parsed, 'major'>): string {
  return `v${version.major}`;
}
