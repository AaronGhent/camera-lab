import { describe, expect, it } from 'vitest';
import {
  CAMERA_SCHEMA_VERSION,
  CameraDocumentStore,
  CameraSnapshotRecorder,
  parseCameraDocument,
  parseCameraSnapshot,
  serializeCameraDocument,
  serializeCameraSnapshot,
  type CameraStateSnapshot,
} from './CameraSchema';
import { DEFAULT_PROFILES } from './SettingsProfile';
import { CameraMode } from './types';

describe('CameraSchema', () => {
  it('round-trips a profile document', () => {
    const document = {
      schemaVersion: CAMERA_SCHEMA_VERSION,
      profiles: { exploration: DEFAULT_PROFILES.exploration },
      activeProfile: 'exploration',
      perspective: CameraMode.FirstPerson,
    };
    const parsed = parseCameraDocument(serializeCameraDocument(document));
    expect(parsed).not.toBeInstanceOf(Error);
    if (parsed instanceof Error) return;
    expect(parsed.activeProfile).toBe('exploration');
    expect(parsed.perspective).toBe(CameraMode.FirstPerson);
    expect(parsed.profiles.exploration.name).toBe('exploration');
  });

  it('migrates a legacy document without a schema version', () => {
    const parsed = parseCameraDocument({ profiles: { exploration: DEFAULT_PROFILES.exploration } });
    expect(parsed).not.toBeInstanceOf(Error);
    if (parsed instanceof Error) return;
    expect(parsed.schemaVersion).toBe(CAMERA_SCHEMA_VERSION);
  });

  it('rejects invalid or future documents', () => {
    expect(parseCameraDocument('{bad')).toBeInstanceOf(Error);
    expect(parseCameraDocument({ schemaVersion: 99, profiles: {} })).toBeInstanceOf(Error);
    expect(parseCameraDocument({ schemaVersion: 1, profiles: {}, activeProfile: 'missing' })).toBeInstanceOf(Error);
  });

  it('round-trips a runtime snapshot and rejects malformed snapshots', () => {
    const snapshot: CameraStateSnapshot = {
      schemaVersion: CAMERA_SCHEMA_VERSION,
      mode: CameraMode.ThirdPerson,
      profileStack: [{ name: 'exploration', priority: 0 }],
      azimuthDeg: 12,
      elevationDeg: 8,
      followTarget: { x: 1, y: 2, z: 3 },
      crouchAmount: 0.5,
      tightSpace: false,
      firstPerson: false,
      underwater: false,
      underwaterDepth: 0,
      pluginIds: ['water-clearance'],
    };
    const parsed = parseCameraSnapshot(serializeCameraSnapshot(snapshot));
    expect(parsed).toEqual(snapshot);
    expect(parseCameraSnapshot({ mode: 'third-person' })).toBeInstanceOf(Error);
  });

  it('stores versioned documents safely', () => {
    const values = new Map<string, string>();
    const store = new CameraDocumentStore({
      storage: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
          values.set(key, value);
        },
      },
      storageKey: 'test.document',
    });
    const document = {
      schemaVersion: CAMERA_SCHEMA_VERSION,
      profiles: { exploration: DEFAULT_PROFILES.exploration },
      activeProfile: 'exploration',
    };
    expect(store.save(document)).toBe(true);
    expect(store.load()?.activeProfile).toBe('exploration');
    expect(store.save({ ...document, activeProfile: 'missing' })).toBe(false);
  });

  it('records bounded snapshots and exports JSON', () => {
    const recorder = new CameraSnapshotRecorder(2);
    const snapshot: CameraStateSnapshot = {
      schemaVersion: CAMERA_SCHEMA_VERSION,
      mode: CameraMode.ThirdPerson,
      profileStack: [],
      azimuthDeg: 0,
      elevationDeg: 0,
      followTarget: { x: 0, y: 0, z: 0 },
      crouchAmount: 0,
      tightSpace: false,
      firstPerson: false,
      underwater: false,
      underwaterDepth: 0,
      pluginIds: [],
    };
    recorder.record(snapshot);
    recorder.record(snapshot);
    recorder.record(snapshot);
    expect(recorder.length).toBe(2);
    expect(JSON.parse(recorder.export())).toHaveLength(2);
    recorder.clear();
    expect(recorder.length).toBe(0);
  });
});
