import { UNDERWATER_CAMERA_MARGIN, waterCameraCeiling } from './WaterClearance';
import type { CameraFrameState, CameraPipelinePlugin } from './types';

/** Surface tolerance for the underwater state transition. */
const UNDERWATER_STATE_EPSILON = 0.01;

/** Options for the water ceiling plugin. */
export interface WaterClearancePluginOptions {
  /** Sampled surface height at a world position, or null when there is no water. */
  getWaterLevel: (x: number, z: number) => number | null;
  /** Distance kept below the surface. Defaults to 0.3. */
  margin?: number;
}

/**
 * Hard water ceiling for gameplay and aim modes. Cinematic shots may cross the
 * surface; the underwater state still follows the lens.
 *
 * The plugin is engine and game agnostic: it reads the head from the frame
 * state, samples the surface at the follow target and writes the underwater
 * flags back to the same state. The host owns the public accessors.
 */
export class WaterClearancePlugin implements CameraPipelinePlugin {
  readonly id = 'water-clearance';

  private readonly _getWaterLevel: (x: number, z: number) => number | null;
  private readonly _margin: number;

  constructor(options: WaterClearancePluginOptions) {
    this._getWaterLevel = options.getWaterLevel;
    this._margin = options.margin ?? UNDERWATER_CAMERA_MARGIN;
  }

  afterPosition(state: CameraFrameState): void {
    const waterY = this._getWaterLevel(state.followTarget.x, state.followTarget.z);

    if (waterY === null || !Number.isFinite(waterY)) {
      state.underwater = false;
      state.underwaterDepth = 0;
      return;
    }

    if (state.isCinematic) {
      // Cinematic may cross the surface smoothly. Do not clamp it.
      state.underwater = state.position.y < waterY - UNDERWATER_STATE_EPSILON;
      state.underwaterDepth = Math.max(0, waterY - state.position.y);
      return;
    }

    state.position.y = waterCameraCeiling(
      state.position.y,
      waterY,
      state.headPosition.y,
      this._margin,
    );
    state.underwater = state.position.y < waterY - UNDERWATER_STATE_EPSILON;
    state.underwaterDepth = Math.max(0, waterY - state.position.y);
  }
}
