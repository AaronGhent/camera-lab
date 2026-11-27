export interface InputState {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
  lookX: number;
  lookY: number;
}

export interface InputManager {
  state: InputState;
}
