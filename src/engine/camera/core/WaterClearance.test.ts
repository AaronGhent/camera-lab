import { describe, expect, it } from 'vitest';
import { UNDERWATER_CAMERA_MARGIN, waterCameraCeiling } from './WaterClearance';

describe('waterCameraCeiling', () => {
  it('leaves the camera alone while the head is above water', () => {
    expect(waterCameraCeiling(8, 5, 6)).toBe(8);
  });

  it('clamps the camera below the surface once the head is submerged', () => {
    expect(waterCameraCeiling(8, 5, 4)).toBe(5 - UNDERWATER_CAMERA_MARGIN);
  });

  it('does not lift a camera that is already below the surface', () => {
    expect(waterCameraCeiling(2, 5, 4)).toBe(2);
  });

  it('keeps a finite camera when the water is unknown', () => {
    expect(waterCameraCeiling(2, Number.NaN, 4)).toBe(2);
  });

  it('treats a head exactly at the surface as above water', () => {
    expect(waterCameraCeiling(8, 5, 5)).toBe(8);
  });

  it('parity: keeps the 0.3 unit margin', () => {
    expect(UNDERWATER_CAMERA_MARGIN).toBe(0.3);
    expect(waterCameraCeiling(8, 5, 4)).toBe(4.7);
  });
});
