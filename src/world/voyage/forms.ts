import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { DRILL } from '../../../sim/mirage/auger.ts';
import { freshParts, type CraftParts } from '../../../sim/mirage/craft.ts';
import type { VoyageKit } from '../../../sim/mirage/voyage.ts';
import { castClose } from '../../render/close-shadow.ts';
import { fadeReflections } from '../../render/vehicle-probe.ts';
import { softenGlints } from '../car-glint.ts';
import { glslNumber, glslVector } from '../mirage/glsl.ts';
import { drillingAt } from './earth-plan.ts';
import { litVoyageCraft } from './field-light.ts';
import { tidalStretch } from './tidal.ts';

export const FORMS_FILE = 'voyage/kit/forms.glb';

export const FORMS = {
  shells: ['Flight', 'Hydrofoil', 'Nautilus', 'Borer', 'Orbiter'],
  pairs: ['Cowling', 'Tunnel', 'Plane', 'Shield', 'Delta', 'Rudder', 'Elevon'],
  hinges: ['Sail', 'Impeller', 'Auger', 'Flywheel'],
  skin: { close: [0.04, 0.83], hide: [0.18, 0.95], lamps: [0.02, 0.43], wheels: [0.56, 0.95], width: 0.38, height: 0.25, length: 0.34 },
  wet: [0.015, 0.78], away: [0.005, 0.84], plunge: [0.01, 0.87], bore: [0.02, 0.86], launch: [0.03, 0.76],
  sealed: { from: 0.001, wide: [0, 0.68], high: [0, 0.71], long: [0, 0.8], x: 0.24, y: 0.26, z: 0.27, center: 0.643 },
  duct: { out: [0.19, 0.81], slide: 0.36, back: 0.43, tip: 0.14 },
  sub: { mast: [0.32, 0.99], slide: 1.03, open: [0.03, 0.78], pivot: [0.51, 0.681, 0.316], sweep: 0.86, reach: 0.62, steer: 0.115, lift: 0.078, spin: [3.8, 15.6], run: 57 },
  drill: { cut: [0.14, 1], drive: [0.03, 0.69], stowed: 0.075, shutter: [0.31, 0.96], slide: 0.479, lift: 0.22, stroke: 0.56, spin: [4.1, 13], reduction: 0.42, run: 74 },
  ship: { delta: [0.02, 0.81], sweep: 0.44, reach: 1.82, rudder: [0.28, 0.97], hinge: [2.761, 0.409, -1.75], leading: 0.92, bank: 0.127, yaw: 0.087, flap: [1.815, 0.773, -1.42], climb: 0.116, check: 0.21 },
  finish: { angular: 16, fallback: 0.2, floor: 0.267, emission: 3, edge: [0.59, 0.8], hot: [0.147, 0.029, 0.006] },
  cool: { metres: 15, weights: [0.3, 0.24, 0.18, 0.13, 0.09, 0.06] },
} as const;

const { skin, wet, away, plunge, bore, launch, sealed, duct, sub, drill, ship, finish, cool } = FORMS;
const SIDES = [-1, 1] as const;
type Span = readonly [number, number];
const rise = (amount: number, span: Span): number => smoothstep(...span, amount);

export const freeForm = () => ({ road: 1, wheels: 1, lamps: 1, flight: 0, boat: 0, sub: 0, drill: 0, ship: 0, parts: freshParts() });
type Form = ReturnType<typeof freeForm>;

export function poseOf(parts: CraftParts, kit: VoyageKit, out: Form): Form {
  const tucked = Math.max(parts.wheels, parts.jet, parts.wings), folded = rise(tucked, skin.close), intake = rise(Math.max(parts.hull, parts.deck), wet);
  const stow = rise(kit.screws + kit.head + kit.rockets, away), surface = 1 - stow;
  out.road = 1 - rise(tucked, skin.hide);
  out.lamps = 1 - rise(tucked, skin.lamps);
  out.wheels = 1 - rise(parts.wheels, skin.wheels);
  out.flight = folded * surface * (1 - intake);
  out.boat = folded * surface * intake;
  out.sub = rise(kit.screws, plunge) * (1 - rise(kit.head, bore));
  out.drill = rise(kit.head, bore);
  out.ship = rise(kit.rockets, launch);
  out.parts.wheels = parts.wheels * surface;
  out.parts.wings = parts.wings * surface;
  out.parts.jet = parts.jet * surface;
  out.parts.hull = parts.hull * surface;
  out.parts.deck = parts.deck * surface;
  out.parts.tail = parts.tail * surface;
  return out;
}

export function biteAt(v: number): number {
  let heat = 0;
  for (let i = 0; i < cool.weights.length; i++) heat += drillingAt(v - i * cool.metres) * (cool.weights[i] ?? 0);
  return heat;
}

export function withdraw(stock: THREE.Group, gear: THREE.Group, form: Form): void {
  const { width, length, height } = skin;
  stock.visible = form.road > 0;
  gear.visible = form.wheels > 0;
  stock.scale.set(lerp(width, 1, form.road), lerp(height, 1, form.road), lerp(length, 1, form.road));
  stock.position.y = sealed.center * (1 - stock.scale.y);
  gear.scale.set(lerp(width, 1, form.wheels), lerp(height, 1, form.wheels), lerp(length, 1, form.wheels));
  gear.position.y = sealed.center * (1 - gear.scale.y);
}

function shellSkin(material: THREE.MeshStandardMaterial, paint: THREE.Color, heat: THREE.IUniform<number>, cutter: boolean): void {
  for (const texture of [material.map, material.normalMap, material.roughnessMap]) {
    if (texture) texture.anisotropy = finish.angular;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uFormPaint'] = { value: paint };
    shader.uniforms['uFormHeat'] = heat;
    shader.vertexShader = 'attribute vec4 _finish;\nvarying vec4 vFinish;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = _finish;');
    shader.fragmentShader = 'varying vec4 vFinish;\nuniform vec3 uFormPaint;\nuniform float uFormHeat;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(vec3(1.0), uFormPaint, vFinish.y);
totalEmissiveRadiance += diffuseColor.rgb * vFinish.z * ${glslNumber(finish.emission)};
diffuseColor.rgb *= vFinish.w;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor *= vFinish.x;
roughnessFactor = max(roughnessFactor, ${finish.floor});${cutter ? `
float forge = uFormHeat * smoothstep(${finish.edge.map(glslNumber).join(', ')}, vFinish.x);
totalEmissiveRadiance += ${glslVector(finish.hot)} * forge * vFinish.w;` : ''}`);
  };
  material.customProgramCacheKey = () => cutter ? 'forms-cutter' : 'forms-shell';
  fadeReflections(material);
}

function open(shell: THREE.Group, amount: number): void {
  shell.visible = amount > sealed.from;
  shell.scale.set(lerp(sealed.x, 1, rise(amount, sealed.wide)), lerp(sealed.y, 1, rise(amount, sealed.high)), lerp(sealed.z, 1, rise(amount, sealed.long)));
  shell.position.y = sealed.center * (1 - shell.scale.y);
}

export function mountForms(model: THREE.Object3D, root: THREE.Group, view: number, paint: THREE.Color, environment: THREE.MeshStandardMaterial | undefined) {
  const group = new THREE.Group(), heat = { value: 0 }, finishes = new Set<THREE.MeshStandardMaterial>();
  group.name = 'Transforming hulls';
  group.visible = false;
  const hinge = (name: string, parent: THREE.Group, x = 0, y = 0, z = 0): THREE.Group => {
    const arm = new THREE.Group(), mesh = model.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) throw new Error(`Missing voyage form ${name}`);
    if (name === 'Auger') mesh.material = mesh.material.clone();
    if (!finishes.has(mesh.material)) {
      shellSkin(mesh.material, paint, heat, name === 'Auger');
      finishes.add(mesh.material);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    castClose(mesh, root, view);
    mesh.position.set(-x, -y, -z);
    arm.position.set(x, y, z);
    arm.name = name + ' hinge';
    arm.add(mesh);
    parent.add(arm);
    return arm;
  };
  const air = hinge('Flight', group), hydro = hinge('Hydrofoil', group), sea = hinge('Nautilus', group), rock = hinge('Borer', group), space = hinge('Orbiter', group);
  const mast = hinge('Sail', sea), fan = hinge('Impeller', sea, 0, DRILL.axis), auger = hinge('Auger', rock, 0, DRILL.axis, DRILL.base);
  const wheel = hinge('Flywheel', rock, 0, DRILL.axis);
  const pairs = SIDES.map((side) => {
    const hand = side < 0 ? 'R' : 'L';
    const delta = hinge('Delta' + hand, space), [x, y, z] = ship.hinge;
    return {
      side, delta, elevon: hinge('Elevon' + hand, delta, side * ship.flap[0], ship.flap[1], ship.flap[2]),
      rudder: hinge('Rudder' + hand, delta, side * x, y, z), cover: hinge('Shield' + hand, rock),
      intake: hinge('Cowling' + hand, air), jet: hinge('Tunnel' + hand, hydro),
      vane: hinge('Plane' + hand, sea, side * sub.pivot[0], sub.pivot[1], sub.pivot[2]),
    };
  });
  const soften = softenGlints([...finishes]);
  for (const mat of finishes) litVoyageCraft(mat);
  return {
    group,
    soften,
    update(form: Form, kit: VoyageKit, v: number, speed: number, dt: number, steer: number, pitch: number): void {
      open(air, form.flight);
      open(hydro, form.boat);
      open(sea, form.sub);
      open(rock, form.drill);
      open(space, form.ship);
      tidalStretch(group, v, kit.rockets);
      group.visible = air.visible || hydro.visible || sea.visible || rock.visible || space.visible;
      if (!group.visible) return;
      if (environment) for (const mat of finishes) {
        mat.envMap = environment.envMap;
        mat.envMapIntensity = Math.max(finish.fallback, environment.envMapIntensity);
      }
      const drive = rise(kit.head, drill.drive);
      const blades = rise(kit.head, drill.cut);
      auger.visible = kit.head > 0;
      auger.scale.set(lerp(drill.stowed, 1, drive), lerp(drill.stowed, 1, drive), lerp(drill.stowed, 1, blades));
      const turn = dt * drive * lerp(...drill.spin, clamp(speed / drill.run, 0, 1));
      auger.rotation.z = (auger.rotation.z - turn) % (2 * Math.PI);
      wheel.rotation.z = (wheel.rotation.z + turn * drill.reduction) % (2 * Math.PI);
      heat.value = form.drill > 0 ? biteAt(v) * drive : 0;
      fan.rotation.z = (fan.rotation.z + dt * form.sub * lerp(...sub.spin, clamp(speed / sub.run, 0, 1))) % (2 * Math.PI);
      mast.position.y = -sub.slide * (1 - rise(form.sub, sub.mast));
      const sky = 1 - rise(form.flight, duct.out), hull = 1 - rise(form.boat, duct.out), folded = 1 - rise(form.sub, sub.open);
      const retract = 1 - rise(kit.head, drill.shutter), sweep = 1 - rise(form.ship, ship.delta);
      for (const { side, intake, jet, vane, cover, delta, rudder, elevon } of pairs) {
        intake.position.set(-side * duct.slide * sky, 0, duct.back * sky);
        intake.rotation.z = side * sky * duct.tip;
        jet.position.set(-side * duct.slide * hull, 0, duct.back * hull);
        jet.rotation.z = -side * hull * duct.tip;
        vane.position.x = side * (sub.pivot[0] - sub.reach * folded);
        vane.rotation.set(pitch * sub.lift + steer * side * sub.steer, side * sub.sweep * folded, 0);
        cover.position.set(-side * drill.slide * retract, 0, drill.stroke * retract);
        cover.rotation.z = side * drill.lift * retract;
        delta.position.x = -side * ship.reach * sweep;
        delta.rotation.y = side * ship.sweep * sweep;
        elevon.rotation.x = Math.max(0, side * steer * ship.bank + pitch * ship.climb) + ship.check * Math.sin(Math.PI * sweep);
        rudder.rotation.set(0, steer * ship.yaw, side * (ship.leading * (1 - rise(form.ship, ship.rudder)) + pitch * ship.bank));
      }
    },
  };
}

export type Forms = ReturnType<typeof mountForms>;
