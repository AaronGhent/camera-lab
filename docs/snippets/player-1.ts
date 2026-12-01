// Only the `snippet` region appears in the guide. The declarations stand in for the input state,
// the world queries and the avatar root that the page provides.
import type { MoveInput, PlanarDirection } from 'camera-lab/player';

declare const azimuthRadians: number;
declare const dt: number;
declare const input: { state: MoveInput & { sprint: boolean; jump: boolean; crouch: boolean } };
declare const world: {
  playerGroundHeight: (x: number, z: number, currentY: number) => number;
  resolveCollisions: (
    x: number,
    z: number,
    currentY: number,
    height: number,
    heading: number,
    grounded: boolean,
  ) => PlanarDirection;
  ceilingHeight: (x: number, z: number) => number;
};
declare const playerRoot: {
  position: { set(x: number, y: number, z: number): void };
  rotation: { y: number };
};

// #region snippet
import { CharacterController, cameraRelativeDirection } from 'camera-lab/player';

const controller = new CharacterController();

const move = cameraRelativeDirection(azimuthRadians, input.state);
const player = controller.update(
  dt,
  {
    move,
    sprint: input.state.sprint,
    jump: input.state.jump,
    crouch: input.state.crouch,
  },
  world.playerGroundHeight,
  world.resolveCollisions,
  world.ceilingHeight,
);

playerRoot.position.set(player.x, player.y, player.z);
playerRoot.rotation.y = player.heading;
// #endregion snippet
