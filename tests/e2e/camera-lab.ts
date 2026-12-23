export interface CameraLabState {
  mode: string;
  cycleStep: string;
  azimuthDeg: number;
  elevationDeg: number;
  distance: number;
  fovDeg: number;
  isFirstPerson: boolean;
  isTransitioning: boolean;
  tightSpace: boolean;
  dialogue: boolean;
  focusTargetId: string | null;
  avatarHidden: boolean;
  followTarget: { x: number; y: number; z: number };
}

export interface CameraLabPlayer {
  x: number;
  y: number;
  z: number;
  speed: number;
  heading: number;
  grounded: boolean;
  crouch: number;
  height: number;
}

export interface CameraLabApi {
  isReady: true;
  getState(): CameraLabState;
  getPlayer(): CameraLabPlayer;
  getGroundHeight(x: number, z: number): number;
  setMode(mode: 'third' | 'first' | 'iso' | 'cinematic'): void;
  setAutoRotate(enabled: boolean): void;
  setStrain(value: number): void;
  setBodyMount(enabled: boolean | null): void;
  shake(): void;
  readonly strain: number;
  readonly motionScale: number;
  readonly bodyMountOverride: boolean | null;
  readonly lastShakeOffset: { x: number; y: number; z: number };
  openDocs(topicId?: string): void;
  closeDocs(): void;
}

declare global {
  interface Window {
    __cameraLab?: CameraLabApi;
  }
}
