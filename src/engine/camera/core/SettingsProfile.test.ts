import { describe, expect, it } from 'vitest';
import {
  blendProfiles,
  DEFAULT_PROFILES,
  validateProfile,
  type SettingsProfile,
} from './SettingsProfile';

function collectNumericFields(profile: SettingsProfile, prefix = ''): Array<{ path: string; value: number }> {
  const fields: Array<{ path: string; value: number }> = [];

  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'number') {
      fields.push({ path, value });
      return;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return;

    for (const [key, nestedValue] of Object.entries(value)) {
      walk(nestedValue, path ? `${path}.${key}` : key);
    }
  };

  walk(profile, prefix);
  return fields;
}

describe('DEFAULT_PROFILES.isometric', () => {
  it('exists, validates without errors, and differs from exploration framing', () => {
    const isometric = DEFAULT_PROFILES.isometric;
    const exploration = DEFAULT_PROFILES.exploration;

    expect(isometric).toBeDefined();
    expect(validateProfile(isometric)).toBeNull();

    expect(
      Math.abs(isometric.framing.cameraDistance - exploration.framing.cameraDistance),
    ).toBeGreaterThanOrEqual(0.01);
    expect(
      Math.abs(isometric.framing.pivotHeight - exploration.framing.pivotHeight),
    ).toBeGreaterThanOrEqual(0.01);
    expect(
      Math.abs(isometric.framing.baseFov - exploration.framing.baseFov),
    ).toBeGreaterThanOrEqual(0.01);
  });

  it('blends every numeric field within the exploration/isometric input range', () => {
    const exploration = DEFAULT_PROFILES.exploration;
    const isometric = DEFAULT_PROFILES.isometric;
    const blended = blendProfiles(exploration, isometric, 0.5);

    const explorationFields = collectNumericFields(exploration);
    const isometricFields = collectNumericFields(isometric);

    expect(blended.name).toBe('isometric');
    expect(isometricFields.map(({ path }) => path)).toEqual(
      explorationFields.map(({ path }) => path),
    );

    for (const { path, value: explorationValue } of explorationFields) {
      const isometricValue = isometricFields.find((field) => field.path === path)?.value;
      const blendedValue = path.split('.').reduce<unknown>((current, key) => {
        if (current === null || typeof current !== 'object') return undefined;
        return (current as Record<string, unknown>)[key];
      }, blended);

      expect(typeof isometricValue).toBe('number');
      expect(typeof blendedValue).toBe('number');
      expect(blendedValue as number).toBeGreaterThanOrEqual(
        Math.min(explorationValue, isometricValue as number),
      );
      expect(blendedValue as number).toBeLessThanOrEqual(
        Math.max(explorationValue, isometricValue as number),
      );
    }
  });
});
