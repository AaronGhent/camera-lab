import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera'
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera'
import { Engine } from '@babylonjs/core/Engines/engine'
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import { Scene } from '@babylonjs/core/scene'
import '@babylonjs/core/Culling/ray'

export type CameraMode = 'orbit' | 'walk'

export interface CameraPose {
  alpha: number
  beta: number
  radius: number
  target: [number, number, number]
}

export interface CameraRigOptions {
  reducedMotion?: boolean
  onPoseChange?: (mode: CameraMode, pose: CameraPose) => void
}

export const CAMERA_PRESETS: Record<string, CameraPose> = {
  home: { alpha: -Math.PI / 2, beta: Math.PI / 3, radius: 11, target: [0, 1.2, 0] },
  front: { alpha: 0, beta: Math.PI / 2.2, radius: 10, target: [0, 1.2, 0] },
  top: { alpha: -Math.PI / 2, beta: 0.18, radius: 14, target: [0, 1, 0] },
  close: { alpha: -Math.PI / 2.4, beta: Math.PI / 2.6, radius: 5.5, target: [0, 1.4, 0] },
}

const TRANSITION_MS = 650
const URL_WRITE_MS = 250

interface Transition {
  from: CameraPose
  to: CameraPose
  elapsed: number
  duration: number
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2

const lerp = (from: number, to: number, t: number): number => from + (to - from) * t

export class CameraRig {
  readonly engine: Engine
  readonly scene: Scene
  readonly orbit: ArcRotateCamera
  readonly walk: UniversalCamera
  private readonly canvas: HTMLCanvasElement
  private readonly reducedMotion: boolean
  private readonly onPoseChange?: (mode: CameraMode, pose: CameraPose) => void
  private mode: CameraMode = 'orbit'
  private transition: Transition | null = null
  private autoRotate = false
  private lastUrlWrite = 0

  constructor(canvas: HTMLCanvasElement, options: CameraRigOptions = {}) {
    this.canvas = canvas
    this.reducedMotion = options.reducedMotion ?? false
    this.onPoseChange = options.onPoseChange

    this.engine = new Engine(canvas, true, { stencil: true, antialias: true }, true)
    this.scene = new Scene(this.engine)
    this.scene.clearColor.set(0.043, 0.051, 0.059, 1)

    this.orbit = new ArcRotateCamera(
      'orbit-camera',
      CAMERA_PRESETS.home.alpha,
      CAMERA_PRESETS.home.beta,
      CAMERA_PRESETS.home.radius,
      Vector3.FromArray(CAMERA_PRESETS.home.target),
      this.scene,
    )
    this.orbit.lowerRadiusLimit = 2.5
    this.orbit.upperRadiusLimit = 32
    this.orbit.wheelDeltaPercentage = 0.012
    this.orbit.pinchDeltaPercentage = 0.012
    this.orbit.panningSensibility = 140
    this.orbit.angularSensibilityX = 900
    this.orbit.angularSensibilityY = 900
    this.orbit.inertia = 0.82
    this.orbit.minZ = 0.05

    this.walk = new UniversalCamera('walk-camera', new Vector3(0, 1.7, -9), this.scene)
    this.walk.setTarget(new Vector3(0, 1.5, 0))
    this.walk.speed = 0.22
    this.walk.inertia = 0.7
    this.walk.minZ = 0.05
    this.walk.ellipsoid = new Vector3(0.3, 0.8, 0.3)

    this.scene.activeCamera = this.orbit
    this.orbit.attachControl(this.canvas, true)

    this.scene.onBeforeRenderObservable.add(() => this.tick())
    this.scene.onAfterRenderObservable.add(() => this.persistPose())
    this.scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERDOUBLETAP || this.mode !== 'orbit') return
      const picked = this.scene.pick(this.scene.pointerX, this.scene.pointerY)
      if (picked?.pickedMesh?.metadata?.focusable) this.focusOn(picked.pickedMesh)
    })

    window.addEventListener('resize', this.resize)
    this.engine.runRenderLoop(() => this.scene.render())
    this.resize()
    this.applyPoseFromUrl()
  }

  get currentMode(): CameraMode {
    return this.mode
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return
    this.mode = mode
    this.orbit.detachControl()
    this.walk.detachControl()
    if (mode === 'orbit') {
      this.orbit.attachControl(this.canvas, true)
      this.scene.activeCamera = this.orbit
    } else {
      this.walk.attachControl(this.canvas, true)
      this.scene.activeCamera = this.walk
    }
    if (this.onPoseChange) this.onPoseChange(this.mode, this.pose())
  }

  setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled
  }

  applyPreset(name: string, duration = TRANSITION_MS): void {
    const preset = CAMERA_PRESETS[name]
    if (!preset) return
    this.setMode('orbit')
    this.goTo(preset, duration)
  }

  focusOn(mesh: AbstractMesh, duration = TRANSITION_MS): void {
    const sphere = mesh.getBoundingInfo().boundingSphere
    const center = sphere.centerWorld
    const radius = clamp(sphere.radiusWorld * 2.6, 3.5, 24)
    this.setMode('orbit')
    this.goTo(
      {
        alpha: this.orbit.alpha,
        beta: clamp(this.orbit.beta, 0.2, Math.PI - 0.2),
        radius,
        target: [center.x, center.y, center.z],
      },
      duration,
    )
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize)
    this.orbit.detachControl()
    this.walk.detachControl()
    this.scene.dispose()
    this.engine.dispose()
  }

  private goTo(pose: CameraPose, duration: number): void {
    if (this.reducedMotion || duration <= 0) {
      this.transition = null
      this.applyPose(pose)
      return
    }
    this.transition = {
      from: this.pose(),
      to: pose,
      elapsed: 0,
      duration,
    }
  }

  private tick(): void {
    const delta = this.engine.getDeltaTime()
    const transition = this.transition
    if (transition) {
      transition.elapsed += delta
      const t = clamp(transition.elapsed / transition.duration, 0, 1)
      const eased = easeInOutCubic(t)
      this.applyPose({
        alpha: lerp(transition.from.alpha, transition.to.alpha, eased),
        beta: lerp(transition.from.beta, transition.to.beta, eased),
        radius: lerp(transition.from.radius, transition.to.radius, eased),
        target: [
          lerp(transition.from.target[0], transition.to.target[0], eased),
          lerp(transition.from.target[1], transition.to.target[1], eased),
          lerp(transition.from.target[2], transition.to.target[2], eased),
        ],
      })
      if (t === 1) this.transition = null
      return
    }

    if (this.autoRotate && !this.reducedMotion && this.mode === 'orbit') {
      this.orbit.alpha += delta * 0.00012
    }
  }

  private pose(): CameraPose {
    const target = this.orbit.target
    return {
      alpha: this.orbit.alpha,
      beta: this.orbit.beta,
      radius: this.orbit.radius,
      target: [target.x, target.y, target.z],
    }
  }

  private applyPose(pose: CameraPose): void {
    this.orbit.alpha = pose.alpha
    this.orbit.beta = pose.beta
    this.orbit.radius = pose.radius
    this.orbit.setTarget(Vector3.FromArray(pose.target))
  }

  private applyPoseFromUrl(): void {
    const params = new URLSearchParams(window.location.search)
    const mode = params.get('cam')
    if (mode === 'walk') {
      this.setMode('walk')
      return
    }
    const alpha = Number(params.get('alpha'))
    const beta = Number(params.get('beta'))
    const radius = Number(params.get('radius'))
    if (!Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(radius)) return
    const fallback = CAMERA_PRESETS.home
    this.applyPose({
      alpha,
      beta: clamp(beta, 0.05, Math.PI - 0.05),
      radius: clamp(radius, 2.5, 32),
      target: [
        Number(params.get('tx')) || fallback.target[0],
        Number(params.get('ty')) || fallback.target[1],
        Number(params.get('tz')) || fallback.target[2],
      ],
    })
  }

  private persistPose(): void {
    if (this.mode !== 'orbit') return
    const now = performance.now()
    if (now - this.lastUrlWrite < URL_WRITE_MS) return
    this.lastUrlWrite = now
    const params = new URLSearchParams(window.location.search)
    const pose = this.pose()
    params.set('cam', 'orbit')
    params.set('alpha', pose.alpha.toFixed(3))
    params.set('beta', pose.beta.toFixed(3))
    params.set('radius', pose.radius.toFixed(3))
    params.set('tx', pose.target[0].toFixed(2))
    params.set('ty', pose.target[1].toFixed(2))
    params.set('tz', pose.target[2].toFixed(2))
    const next = `${window.location.pathname}?${params.toString()}`
    window.history.replaceState(null, '', next)
    if (this.onPoseChange) this.onPoseChange(this.mode, pose)
  }

  private resize = (): void => {
    this.engine.resize()
  }
}
