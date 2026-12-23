import { describe, expect, it } from 'vitest';
import {
  BoxConfiner,
  CompositeConfiner,
  SphereConfiner,
  VerticalBandConfiner,
} from './CameraConfiner';

describe('CameraConfiner', () => {
  it('clamps to a box', () => {
    const box = new BoxConfiner({ x: -1, y: 0, z: -2 }, { x: 1, y: 3, z: 2 });
    expect(box.confine({ x: 5, y: -5, z: 0 })).toEqual({ x: 1, y: 0, z: 0 });
  });

  it('clamps to a sphere radius', () => {
    const sphere = new SphereConfiner({ x: 0, y: 0, z: 0 }, 2);
    const result = sphere.confine({ x: 0, y: 0, z: 4 });
    expect(result.x).toBeCloseTo(0);
    expect(result.z).toBeCloseTo(2);
  });

  it('clamps to a vertical band and composes confiners', () => {
    const composite = new CompositeConfiner([
      new BoxConfiner({ x: -5, y: -5, z: -5 }, { x: 5, y: 5, z: 5 }),
      new VerticalBandConfiner(1, 2),
    ]);
    expect(composite.confine({ x: 9, y: 0, z: -9 })).toEqual({ x: 5, y: 1, z: -5 });
  });
});
