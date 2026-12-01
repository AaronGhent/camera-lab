import {
  type AbstractMesh,
  type AnimationGroup,
  type AssetContainer,
  type InstantiatedEntries,
  Mesh,
  MeshBuilder,
  MeshoptCompression,
  type Scene,
  type Skeleton,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/loaders/glTF';

const CAT_ASSET_URL = 'cat/cat.glb';
const MESHOPT_DECODER_URL = 'vendor/meshopt_decoder.js';
const MIN_MOVE_SPEED = 0.05;
const FOCUS_HEIGHT_RATIO = 0.66;
const CROUCH_SQUASH = 0.32;

export interface CatMotion {
  speed: number;
  walkSpeed: number;
  runSpeed: number;
  grounded: boolean;
  crouch: number;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function findGroup(groups: AnimationGroup[], pattern: RegExp): AnimationGroup {
  const group = groups.find((candidate) => pattern.test(candidate.name));
  if (!group) {
    throw new Error(`cat.glb is missing an animation group matching ${pattern}`);
  }
  return group;
}

export class CatModelAsset {
  private constructor(private readonly _container: AssetContainer) {}

  static async load(scene: Scene): Promise<CatModelAsset> {
    // cat.glb is meshopt-compressed and Babylon fetches its decoder from cdn.babylonjs.com
    // by default. The demo must not fetch code from a third-party host at runtime. The URL
    // is read when the first buffer is decoded, so it has to be set before the load starts.
    MeshoptCompression.Configuration = {
      decoder: { url: new URL(MESHOPT_DECODER_URL, document.baseURI).href },
    };
    const url = new URL(CAT_ASSET_URL, document.baseURI).href;
    const container = await LoadAssetContainerAsync(url, scene);
    return new CatModelAsset(container);
  }

  create(
    name: string,
    position: Vector3,
    rotationY: number,
    targetHeight: number,
  ): CatModel {
    const entries = this._container.instantiateModelsToScene(
      (sourceName) => `${name}-${sourceName}`,
    );
    return new CatModel(
      this._container.scene,
      name,
      entries,
      position,
      rotationY,
      targetHeight,
    );
  }

  dispose(): void {
    this._container.dispose();
  }
}

export class CatModel {
  readonly root: Mesh;
  readonly meshes: AbstractMesh[] = [];
  readonly focusHeight: number;

  private readonly _modelRoot: TransformNode;
  private readonly _entries: InstantiatedEntries;
  private readonly _skeleton: Skeleton;
  private readonly _baseScale: number;
  private readonly _baseOffsetY: number;
  private readonly _walk: AnimationGroup;
  private readonly _run: AnimationGroup;
  private _idle = true;

  constructor(
    scene: Scene,
    name: string,
    entries: InstantiatedEntries,
    position: Vector3,
    rotationY: number,
    targetHeight: number,
  ) {
    this._entries = entries;

    const root = MeshBuilder.CreateBox(`${name}-root`, { size: 0.01 }, scene);
    root.isVisible = false;
    root.isPickable = false;
    this.root = root;

    const modelRoot = new TransformNode(`${name}-model`, scene);
    modelRoot.parent = root;
    this._modelRoot = modelRoot;

    for (const node of entries.rootNodes) {
      node.parent = modelRoot;
      if (node instanceof Mesh) this.meshes.push(node);
      this.meshes.push(...node.getChildMeshes(false));
    }

    for (const mesh of this.meshes) {
      mesh.isPickable = false;
      mesh.computeWorldMatrix(true);
    }

    const bounds = modelRoot.getHierarchyBoundingVectors(true);
    const height = Math.max(bounds.max.y - bounds.min.y, 0.001);
    const scale = targetHeight / height;
    this._baseScale = scale;
    this._baseOffsetY = -bounds.min.y * scale;
    modelRoot.scaling.setAll(scale);
    modelRoot.position.y = this._baseOffsetY;
    this.focusHeight = targetHeight * FOCUS_HEIGHT_RATIO;

    const skeleton =
      entries.skeletons[0] ?? this.meshes.find((mesh) => mesh.skeleton)?.skeleton;
    if (!skeleton) {
      throw new Error('cat.glb is missing its skeleton');
    }
    this._skeleton = skeleton;

    this._walk = findGroup(entries.animationGroups, /walk/i);
    this._run = findGroup(entries.animationGroups, /run/i);
    for (const group of [this._walk, this._run]) {
      group.enableBlending = true;
      group.start(true);
      group.weight = 0;
      group.speedRatio = 1;
    }
    this._skeleton.returnToRest();

    root.position.copyFrom(position);
    root.rotation.y = rotationY;
  }

  update(motion: CatMotion): void {
    const crouchScale = 1 - CROUCH_SQUASH * clamp01(motion.crouch);
    this._modelRoot.scaling.y = this._baseScale * crouchScale;
    this._modelRoot.position.y = this._baseOffsetY * crouchScale;

    const speed = Math.max(0, motion.speed);
    const moving = motion.grounded && speed > MIN_MOVE_SPEED;

    if (moving) {
      const walkSpeed = Math.max(0.001, motion.walkSpeed);
      const runSpeed = Math.max(walkSpeed + 0.001, motion.runSpeed);
      const runWeight = clamp01((speed - walkSpeed) / (runSpeed - walkSpeed));
      const walkWeight = 1 - runWeight;

      this._walk.weight = walkWeight;
      this._run.weight = runWeight;
      this._walk.speedRatio = Math.min(1.6, Math.max(0.5, speed / walkSpeed));
      this._run.speedRatio = Math.min(1.6, Math.max(0.5, speed / runSpeed));
      this._idle = false;
      return;
    }

    this._walk.weight = 0;
    this._run.weight = 0;

    if (motion.grounded) {
      if (!this._idle) {
        this._idle = true;
        this._skeleton.returnToRest();
      }
    } else {
      this._idle = false;
    }
  }

  dispose(): void {
    this._entries.dispose();
    this.root.dispose(false, false);
  }
}
