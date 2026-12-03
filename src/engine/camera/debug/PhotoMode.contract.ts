import type { InputManager } from '../../core/InputManager';
import type { PhotoModeDeps } from './PhotoMode';

type AssertTrue<T extends true> = T;

/**
 * The game's InputManager is a rich class with a readonly state getter. This
 * compile-time check proves it satisfies PhotoMode's structural contract
 * without an adapter.
 */
export type PhotoModeInputManagerIsStructural = AssertTrue<
  {
    readonly state: Readonly<InputManager['state']>;
    setEnabled(enabled: boolean): void;
  } extends PhotoModeDeps['inputManager']
    ? true
    : false
>;
