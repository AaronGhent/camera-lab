import {
  DEFAULT_PROFILES,
  parseProfile,
  validateProfile,
  type SettingsProfile,
} from './SettingsProfile';
import {
  resolveCameraAccessibility,
  type CameraAccessibilitySettings,
} from './CameraAccessibility';
import { isPerspective, type Perspective, type Vector3Like } from './types';

/** Current version of camera profile and snapshot documents. */
export const CAMERA_SCHEMA_VERSION = 1;

/** A versioned document of camera profiles and settings. */
export interface CameraProfileDocument {
  schemaVersion: number;
  profiles: Record<string, SettingsProfile>;
  activeProfile?: string;
  perspective?: Perspective;
  accessibility?: CameraAccessibilitySettings;
}

/** A versioned runtime snapshot used by diagnostics, replay and restore. */
export interface CameraStateSnapshot {
  schemaVersion: number;
  mode: string;
  profileStack: Array<{ name: string; priority: number }>;
  azimuthDeg: number;
  elevationDeg: number;
  followTarget: Vector3Like;
  crouchAmount: number;
  tightSpace: boolean;
  firstPerson: boolean;
  underwater: boolean;
  underwaterDepth: number;
  perspective?: Perspective;
  pluginIds: string[];
  frame?: {
    position: Vector3Like;
    target: Vector3Like;
    fovDeg: number;
    rollDeg?: number;
  };
  pluginState?: Record<string, unknown>;
}

/** Serialize a camera document. */
export function serializeCameraDocument(document: CameraProfileDocument): string {
  return JSON.stringify(document);
}

/**
 * Parse a camera document, migrate older versions and validate profile data.
 * Returns an `Error` when the document cannot be trusted.
 */
export function parseCameraDocument(input: string | unknown): CameraProfileDocument | Error {
  let raw: unknown;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (error) {
      return new Error(`Invalid camera document JSON: ${(error as Error).message}`);
    }
  } else {
    raw = input;
  }

  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return new Error('Camera document must be an object');
  }

  const migrated = migrateCameraDocument(raw as Record<string, unknown>);
  if (migrated instanceof Error) return migrated;

  const rawProfiles = migrated.profiles;
  if (rawProfiles === null || typeof rawProfiles !== 'object' || Array.isArray(rawProfiles)) {
    return new Error('Camera document profiles must be an object');
  }

  const profiles: Record<string, SettingsProfile> = {};
  for (const [name, rawProfile] of Object.entries(rawProfiles as Record<string, unknown>)) {
    const parsed = parseProfile(JSON.stringify(rawProfile));
    if (parsed instanceof Error) return new Error(`Profile "${name}" is invalid: ${parsed.message}`);
    profiles[name] = parsed;
  }

  const activeProfile = migrated.activeProfile;
  if (activeProfile !== undefined) {
    if (typeof activeProfile !== 'string' || activeProfile.length === 0) {
      return new Error('Camera document activeProfile must be a non-empty string');
    }
    if (!(activeProfile in profiles)) {
      return new Error(`Camera document activeProfile "${activeProfile}" is not in profiles`);
    }
  }

  const perspective = migrated.perspective;
  if (perspective !== undefined && !isPerspective(perspective)) {
    return new Error('Camera document perspective is invalid');
  }

  const accessibility = resolveCameraAccessibility(
    migrated.accessibility as Partial<CameraAccessibilitySettings> | undefined,
  );

  return {
    schemaVersion: CAMERA_SCHEMA_VERSION,
    profiles,
    activeProfile,
    perspective,
    accessibility,
  };
}

/** Migrate a raw document to the current schema version. */
export function migrateCameraDocument(raw: Record<string, unknown>): Record<string, unknown> | Error {
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;
  if (version > CAMERA_SCHEMA_VERSION) {
    return new Error(
      `Camera document schema ${version} is newer than supported version ${CAMERA_SCHEMA_VERSION}`,
    );
  }
  if (version < 1) {
    return {
      ...raw,
      schemaVersion: CAMERA_SCHEMA_VERSION,
      profiles:
        raw.profiles ?? { exploration: DEFAULT_PROFILES.exploration },
    };
  }
  return raw;
}

/** Validate and normalize a profile document. */
export function validateCameraDocument(document: CameraProfileDocument): string | null {
  for (const [name, profile] of Object.entries(document.profiles)) {
    const error = validateProfile(profile);
    if (error !== null) return `Profile "${name}": ${error}`;
  }
  return null;
}

/** Minimal storage contract for versioned camera documents. */
export interface CameraDocumentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Options for the camera document store. */
export interface CameraDocumentStoreOptions {
  storage?: CameraDocumentStorage;
  storageKey?: string;
}

/** Default storage key for camera documents. */
export const DEFAULT_CAMERA_DOCUMENT_STORAGE_KEY = 'camera-lab.document';

function defaultDocumentStorage(): CameraDocumentStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** Safe versioned store for camera profile documents and accessibility settings. */
export class CameraDocumentStore {
  private readonly _storage: CameraDocumentStorage | undefined;
  private readonly _key: string;

  constructor(options: CameraDocumentStoreOptions = {}) {
    this._storage = options.storage ?? defaultDocumentStorage();
    this._key = options.storageKey ?? DEFAULT_CAMERA_DOCUMENT_STORAGE_KEY;
  }

  load(): CameraProfileDocument | null {
    if (!this._storage) return null;
    try {
      const raw = this._storage.getItem(this._key);
      if (raw === null) return null;
      const parsed = parseCameraDocument(raw);
      return parsed instanceof Error ? null : parsed;
    } catch {
      return null;
    }
  }

  save(document: CameraProfileDocument): boolean {
    if (!this._storage) return false;
    const parsed = parseCameraDocument(document);
    if (parsed instanceof Error) return false;
    try {
      this._storage.setItem(this._key, serializeCameraDocument(parsed));
      return true;
    } catch {
      return false;
    }
  }
}

/** Serialize a runtime snapshot. */
/** Bounded recorder for per-frame camera snapshots. */
export class CameraSnapshotRecorder {
  private readonly _frames: CameraStateSnapshot[] = [];

  constructor(private readonly _maxFrames: number = 600) {}

  get frames(): readonly CameraStateSnapshot[] {
    return this._frames;
  }

  get length(): number {
    return this._frames.length;
  }

  record(snapshot: CameraStateSnapshot): void {
    this._frames.push(snapshot);
    const limit = Math.max(1, this._maxFrames);
    if (this._frames.length > limit) this._frames.shift();
  }

  clear(): void {
    this._frames.length = 0;
  }

  export(): string {
    return JSON.stringify(this._frames);
  }
}

export function serializeCameraSnapshot(snapshot: CameraStateSnapshot): string {
  return JSON.stringify(snapshot);
}

/** Parse a runtime snapshot, returning an `Error` when it is malformed. */
export function parseCameraSnapshot(input: string | unknown): CameraStateSnapshot | Error {
  let raw: unknown;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (error) {
      return new Error(`Invalid camera snapshot JSON: ${(error as Error).message}`);
    }
  } else {
    raw = input;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return new Error('Camera snapshot must be an object');
  }
  const snapshot = raw as CameraStateSnapshot;
  if (snapshot.schemaVersion > CAMERA_SCHEMA_VERSION) {
    return new Error(
      `Camera snapshot schema ${snapshot.schemaVersion} is newer than supported version ${CAMERA_SCHEMA_VERSION}`,
    );
  }
  if (typeof snapshot.mode !== 'string' || !Array.isArray(snapshot.profileStack)) {
    return new Error('Camera snapshot is missing mode or profileStack');
  }
  if (
    !Number.isFinite(snapshot.azimuthDeg) ||
    !Number.isFinite(snapshot.elevationDeg) ||
    !snapshot.followTarget ||
    !Number.isFinite(snapshot.followTarget.x) ||
    !Number.isFinite(snapshot.followTarget.y) ||
    !Number.isFinite(snapshot.followTarget.z)
  ) {
    return new Error('Camera snapshot has invalid transform values');
  }
  return {
    ...snapshot,
    schemaVersion: CAMERA_SCHEMA_VERSION,
    pluginIds: Array.isArray(snapshot.pluginIds) ? snapshot.pluginIds : [],
  };
}
