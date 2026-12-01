import { describe, expect, it } from 'vite-plus/test';
import { Semver } from '../src/index.js';

describe('Semver', () => {
  it('parses stable, prerelease, and build versions', () => {
    expect(Semver.parse('v0.10.2')).toEqual({
      raw: '0.10.2',
      major: 0,
      minor: 10,
      patch: 2,
      prerelease: undefined,
      build: undefined,
      isPrerelease: false,
    });

    expect(Semver.parse('2.0.0-alpha.1+build.42')).toEqual({
      raw: '2.0.0-alpha.1+build.42',
      major: 2,
      minor: 0,
      patch: 0,
      prerelease: 'alpha.1',
      build: 'build.42',
      isPrerelease: true,
    });

    expect(Semver.parse('01.2.3')).toBeUndefined();
    expect(Semver.parse('latest')).toBeUndefined();
  });

  it('distinguishes strictly stable versions and compares numerically', () => {
    expect(Semver.parseStable('v1.2.3-rc.1')).toBeUndefined();
    expect(Semver.parseStable('1.2.3+meta')).toBeUndefined();

    const tags = ['v1.10.0', 'v1.2.0', 'v1.2.10', 'v1.2.2', 'v2.0.0', 'v0.9.9'];
    const sorted = tags
      .map((tag) => Semver.parseStable(tag)!)
      .sort(Semver.compareStable)
      .map((parsed) => Semver.formatTag(parsed.raw));

    expect(sorted).toEqual(['v0.9.9', 'v1.2.0', 'v1.2.2', 'v1.2.10', 'v1.10.0', 'v2.0.0']);
    expect(Semver.majorTag(Semver.parse('3.4.5')!)).toBe('v3');
  });
});
