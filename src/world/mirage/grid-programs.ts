import * as THREE from 'three';

export interface GridLight {
  readonly sun: THREE.DirectionalLight;
  readonly environment: THREE.Texture;
  readonly fog: THREE.FogExp2;
}

type Visit = (object: THREE.Object3D) => void;

export type GridCar = Promise<{ readonly root: THREE.Object3D }>;

export async function linkGrid(player: GridCar, light: GridLight, lamps: THREE.Group, ground: THREE.Group, link: (grid: THREE.Scene) => void): Promise<void> {
  const car = await player.catch(() => null);
  if (car) link(new GridPrograms(light, lamps, ground, car.root));
}

export class GridPrograms extends THREE.Scene {
  private readonly sun: THREE.DirectionalLight;
  private readonly parts: readonly THREE.Object3D[];

  constructor({ sun, environment, fog }: GridLight, lamps: THREE.Group, ground: THREE.Group, car: THREE.Object3D) {
    super();
    this.sun = sun;
    this.environment = environment;
    this.fog = fog;
    this.parts = [...car.children, lamps, ground];
  }

  override traverseVisible(visit: Visit): void {
    visit(this.sun);
    for (const part of this.parts) part.traverseVisible(visit);
  }

  override traverse(visit: Visit): void {
    this.traverseVisible(visit);
  }
}
