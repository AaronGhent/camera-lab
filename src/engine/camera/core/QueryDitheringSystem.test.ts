import { describe, expect, it } from 'vitest';
import { QueryDitheringSystem } from './QueryDitheringSystem';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';
import type { ICameraSceneQuery, MeshReference } from './types';

function makeReference(id: string): MeshReference & { opacity: number } {
  const reference = {
    id,
    opacity: 1,
    getOpacity: () => reference.opacity,
    setOpacity: (value: number) => {
      reference.opacity = value;
    },
    isNonDitherable: false,
  };
  return reference;
}

function makeQuery(hits: () => MeshReference[]): ICameraSceneQuery {
  return {
    raycast: () => null,
    raycastCone: () => [],
    findMeshesOnRay: hits,
    hasLineOfSight: () => true,
    ceilingCheck: () => null,
  };
}

function makeProfile(): SettingsProfile {
  const profile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  profile.dithering.enableDithering = true;
  profile.dithering.ditherMinOpacity = 0.2;
  profile.dithering.ditherSpeed = 10;
  return profile;
}

const CAMERA = { x: 0, y: 0, z: -10 };
const TARGET = { x: 0, y: 0, z: 0 };

describe('QueryDitheringSystem', () => {
  it('restores a faded mesh to full opacity once it stops intersecting', () => {
    const mesh = makeReference('occluder');
    let hits = [mesh];
    const system = new QueryDitheringSystem(makeQuery(() => hits));
    const profile = makeProfile();

    for (let frame = 0; frame < 12; frame += 1) {
      system.update(CAMERA, TARGET, profile, 0.05);
    }
    expect(mesh.opacity).toBeLessThan(0.5);

    hits = [];
    for (let frame = 0; frame < 40; frame += 1) {
      system.update(CAMERA, TARGET, profile, 0.05);
    }
    expect(mesh.opacity).toBeCloseTo(1.0);
  });

  it('fades a mesh that keeps intersecting the camera-to-target ray', () => {
    const mesh = makeReference('occluder');
    const system = new QueryDitheringSystem(makeQuery(() => [mesh]));
    const profile = makeProfile();

    for (let frame = 0; frame < 30; frame += 1) {
      system.update(CAMERA, TARGET, profile, 0.05);
    }
    expect(mesh.opacity).toBeCloseTo(0.2);
  });
});
