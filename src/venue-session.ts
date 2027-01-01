import * as THREE from 'three';
import type { Track } from '../sim/track.ts';
import { GARAGE_ECONOMY, parseGarageProgress } from '../sim/world/garage-upgrades.ts';
import { viewAsked } from './camera/chase-camera.ts';
import type { Controls } from './input.ts';
import type { Debris } from './fx/debris.ts';
import type { Particles } from './fx/particles.ts';
import { createRain } from './fx/rain.ts';
import { SKID_WHEELS, SkidMarks } from './fx/skid-marks.ts';
import type { Hud } from './hud/hud.ts';
import { createTouchControls } from './hud/touch-controls.ts';
import type { WorldMode, WorldModeHooks } from './open-world/world-mode.ts';
import { createArcadeScores, readArcade, type ArcadeScores } from './portal/arcade.ts';
import { UNREFLECTED_LAYER } from './render/reflection.ts';
import type { Sky } from './render/sky.ts';
import type { Stage } from './render/stage.ts';
import { VehicleProbe } from './render/vehicle-probe.ts';
import { backdropKeyFor, usesCarVehicle, usesCoastReflections, type BackdropKey } from './venue-backdrop-plan.ts';
import { createVenueSwitcher, type VenueSwitcher } from './venue-switcher.ts';
export { createVenueSwitcher, type VenueSwitcher } from './venue-switcher.ts';
import { prepareMirage } from './world/mirage/assets.ts';
import { openingTextures } from './world/mirage/land.ts';
import { CAR_PAINTS, loadCar, type CarVisual } from './world/car-model.ts';
import { loadCockpit, type Cockpit } from './world/cockpit.ts';
import { buildMirageVenue, openingVenue } from './world/mirage/venue.ts';
import type { TownTreeAssets } from './world/open-world/town-trees.ts';
import type { OpenWorldVenue } from './world/open-world/venue.ts';
import type { Rider } from './world/rider.ts';
import { prepareSurfaceScans } from './world/surfaces.ts';
import { loadTrafficView, type TrafficView } from './world/traffic-view.ts';
import { leaveRoom } from './world/tunnel-room.ts';
import { venueAddress, venueInfo, VENUE_STORAGE_KEY, type Venue, type VenueId, type VenueInfo } from './world/venue.ts';

export interface ActiveVenue {
  readonly info: VenueInfo;
  readonly openWorld: OpenWorldVenue | null;
  readonly venue: Venue;
  readonly track: Track;
  readonly sky: Sky;
  readonly rider: Rider | null;
  readonly carVisual: CarVisual;
  readonly cockpit: Cockpit | null;
  readonly rearWheels: readonly CarVisual['wheels'][number][];
  readonly rain: ReturnType<typeof createRain>;
  readonly skids: SkidMarks;
  readonly roam: WorldMode | null;
  readonly vehicleProbe: VehicleProbe | null;
  readonly arcade: ArcadeScores;
  readonly touchElement: HTMLElement;
  trafficView: TrafficView | null;
  dispose(): void;
}

export interface VenueSessionOptions {
  readonly stage: Stage;
  readonly hud: Hud;
  readonly hudRoot: HTMLElement;
  readonly controls: Controls;
  readonly smoke: Particles;
  readonly sparks: Particles;
  readonly debris: Debris;
  readonly captureActive: boolean;
  readonly getPaint: () => string;
  readonly writeStorage: (key: string, value: string) => boolean;
  readonly worldHooks: Omit<WorldModeHooks, 'setCarbonSpoiler'>;
  readonly onMounted: (active: ActiveVenue) => void;
}

export interface VenueSession {
  readonly current: ActiveVenue | null;
  picturesReady(): Promise<void>;
  switchTo(id: VenueId): Promise<ActiveVenue | null>;
}

interface PreparedVehicle {
  readonly rider: Rider | null;
  readonly carVisual: CarVisual;
}

interface CachedBackdrop {
  readonly key: BackdropKey;
  readonly openWorld: OpenWorldVenue | null;
  readonly venue: Venue;
  readonly rain: ReturnType<typeof createRain>;
  readonly vehicleProbe: VehicleProbe;
  roam: WorldMode | null;
}



export function createVenueSession(options: VenueSessionOptions): VenueSession {
  const { stage, hud, hudRoot, controls, smoke, sparks, debris, captureActive, getPaint, writeStorage, worldHooks, onMounted } = options;
  const pictures = openingTextures();
  let carCache: Promise<CarVisual> | null = null;
  let loadedCar: CarVisual | null = null;
  let loadedCockpit: Cockpit | null = null;
  let carbonSpoiler = parseGarageProgress(worldHooks.storage.read(GARAGE_ECONOMY.storageKey)).fitted.includes('carbon-spoiler');
  const garageHooks: WorldModeHooks = {
    ...worldHooks,
    setCarbonSpoiler(fitted) {
      carbonSpoiler = fitted;
      loadedCar?.setCarbonSpoiler?.(fitted);
    },
  };
  let riderCache: Promise<Rider> | null = null;
  let loadedRider: Rider | null = null;
  const trafficCache = new Map<'coast' | 'night', Promise<TrafficView | null>>();
  const backdrops = new Map<BackdropKey, CachedBackdrop>();
  const skids = new SkidMarks(SKID_WHEELS.player + SKID_WHEELS.rivals);
  skids.object.layers.set(UNREFLECTED_LAYER);
  stage.scene.add(skids.object);

  let loadedVenues: typeof import('./other-venues.ts') | undefined;
  const otherVenues = () => {
    if (!loadedVenues) throw new Error('Load the other venues before using them');
    return loadedVenues;
  };
  let townTrees: TownTreeAssets | null = null;
  const prepareTownTrees = async (): Promise<void> => {
    townTrees = await otherVenues().loadTownTreeAssets();
  };

  const seatCabin = async (car: CarVisual): Promise<void> => {
    const opensInside = viewAsked(window.location.search) === 'cockpit';
    if (!opensInside) await stage.firstPicture;
    const cockpit = await loadCockpit(stage);
    car.root.add(cockpit.root);
    if (!opensInside) await cockpit.warm();
    cockpit.setPaint(getPaint());
    loadedCockpit = cockpit;
  };

  const fitCraft = async (car: CarVisual): Promise<void> => {
    await stage.firstPicture;
    await car.fitCraft?.((part) => stage.settleIn(part));
  };

  const ensureCar = async (): Promise<CarVisual> => {
    if (!carCache) {
      carCache = loadCar(getPaint()).then((car) => {
        loadedCar = car;
        car.root.visible = false;
        stage.scene.add(car.root);
        void seatCabin(car).catch((error: unknown) => console.error(error));
        void fitCraft(car).catch((error: unknown) => console.error(error));
        return car;
      });
      void carCache.catch(() => {
        carCache = null;
      });
    }
    return carCache;
  };

  const ensureRider = async (): Promise<Rider> => {
    if (!riderCache) {
      riderCache = otherVenues().loadRider().then((rider) => {
        loadedRider = rider;
        rider.root.visible = false;
        stage.scene.add(rider.root);
        return rider;
      });
      void riderCache.catch(() => {
        riderCache = null;
      });
    }
    return riderCache;
  };

  const loadVehicle = async (id: VenueId): Promise<PreparedVehicle> => {
    if (!usesCarVehicle(id)) {
      const rider = await ensureRider();
      return { rider, carVisual: rider };
    }
    const [carVisual] = await Promise.all([ensureCar(), id === 'world' ? prepareTownTrees() : undefined]);
    return { rider: null, carVisual };
  };

  const loadTraffic = (id: VenueId): Promise<TrafficView | null> => {
    const envKey: 'coast' | 'night' = id === 'city' ? 'night' : 'coast';
    let cached = trafficCache.get(envKey);
    if (!cached) {
      cached = loadTrafficView(envKey === 'coast').then((view) => {
        view.group.visible = false;
        stage.scene.add(view.group);
        return view;
      }).catch((error: unknown) => {
        console.error(error);
        hud.toast('Could not load the traffic. Reload to try again.', 'bad');
        return null;
      });
      trafficCache.set(envKey, cached);
    }
    return cached;
  };

  const buildVenue = (key: BackdropKey, initiallyActive: boolean): Venue => {
    if (key === 'city') return otherVenues().buildCityVenue(venueInfo('city'), stage, initiallyActive);
    if (key === 'mirage') return buildMirageVenue(venueInfo('mirage'), stage, initiallyActive);
    return otherVenues().buildCoastVenue(venueInfo('coast'), stage, initiallyActive);
  };

  const ensureBackdrop = (key: BackdropKey, initiallyActive: boolean, built?: Venue): CachedBackdrop => {
    const existing = backdrops.get(key);
    if (existing) return existing;
    const openWorld = key === 'world' ? otherVenues().buildOpenWorldVenue(venueInfo('world'), stage, initiallyActive, townTrees, otherVenues().OPEN_WORLD_SCENERY) : null;
    const venue = built ?? openWorld?.venue ?? buildVenue(key, initiallyActive);
    const rain = createRain(venue.rainColour, venue.rainDensity);
    rain.object.layers.set(UNREFLECTED_LAYER);
    venue.group.visible = initiallyActive;
    rain.object.visible = initiallyActive;
    stage.scene.add(venue.group, rain.object);
    const vehicleProbe = new VehicleProbe(stage.renderer, stage.scene, venue.group, venue.sky.dome);
    const entry: CachedBackdrop = { key, openWorld, venue, rain, vehicleProbe, roam: null };
    backdrops.set(key, entry);
    return entry;
  };

  const prepareScenery = async (id: VenueId): Promise<Venue | undefined> => {
    const opening = !stage.awake && id === 'mirage';
    await Promise.all([prepareSurfaceScans(stage.renderer), id === 'mirage' ? prepareMirage(opening ? pictures.read : undefined) : undefined]);
    return opening ? openingVenue(venueInfo('mirage'), stage, carCache) : undefined;
  };

  const switcher: VenueSwitcher<ActiveVenue> = createVenueSwitcher<ActiveVenue, PreparedVehicle>(
    async id => {
      if (id !== 'mirage') loadedVenues ??= await import('./other-venues.ts');
      const [vehicle, built] = await Promise.all([loadVehicle(id), prepareScenery(id)]);
      if (built || switcher.current) ensureBackdrop(backdropKeyFor(id), false, built);
      return vehicle;
    },
    (id, { rider, carVisual }) => {
      const info = venueInfo(id);
      const paint = getPaint();
      const backdrop = ensureBackdrop(backdropKeyFor(id), true);
      const { openWorld, venue, rain } = backdrop;
      const track = venue.track;
      const sky = venue.sky;

      venue.group.visible = true;
      rain.object.visible = true;
      sky.setActive(true);
      stage.renderer.toneMapping = id === 'coast' || id === 'world' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
      backdrop.vehicleProbe.invalidate();

      if (loadedCar && loadedCar !== carVisual) {
        loadedCar.root.visible = false;
        loadedCar.setBeamReceiver?.(undefined);
      }
      if (loadedRider && loadedRider !== carVisual) loadedRider.root.visible = false;
      carVisual.root.visible = true;
      carVisual.damage.repair();
      carVisual.setCoastFallback?.(usesCoastReflections(id));
      carVisual.setBeamReceiver?.(venue.beamReceiver);
      carVisual.setPaint?.(paint);
      loadedCockpit?.setPaint(paint);
      carVisual.setCarbonSpoiler?.(carbonSpoiler);
      carVisual.root.position.set(0, 0, 0);
      carVisual.root.rotation.set(0, 0, 0);

      let roam: WorldMode | null = null;
      if (openWorld) {
        if (!backdrop.roam) {
          backdrop.roam = otherVenues().createWorldMode(openWorld.world, stage.scene, hudRoot, (object) => stage.hideFromAo(object), (object) => stage.compile(object), paint, garageHooks, openWorld.activity);
        } else {
          backdrop.roam.setActive(true);
          backdrop.roam.setPaint(paint);
        }
        roam = backdrop.roam;
      }

      const touch = createTouchControls(controls, info.id === 'beaver', info.id === 'mirage');
      hudRoot.append(touch.element);
      const arcade = createArcadeScores(captureActive ? null : readArcade(window), info.id);
      const vehicleProbe = carVisual.setReflectionProbe ? backdrop.vehicleProbe : null;

      stage.clearAoHidden();
      for (const overlay of [
        ...venue.overlays,
        ...(openWorld ? openWorld.activity.overlays : []),
        ...(roam ? roam.overlays : []),
        ...carVisual.overlays,
        skids.object,
        smoke.object,
        sparks.object,
      ]) stage.hideFromAo(overlay);

      hud.setVenue({
        current: info.id,
        tagline: info.tagline,
        kicks: info.id === 'beaver',
        paints: info.id === 'beaver' ? [] : CAR_PAINTS,
        currentPaint: paint,
      });
      writeStorage(VENUE_STORAGE_KEY, info.id);
      try {
        window.history.replaceState(null, '', venueAddress(window.location.pathname, info.id, window.location.search));
      } catch {
        void 0;
      }

      let alive = true;
      const active: ActiveVenue = {
        info,
        openWorld,
        venue,
        track,
        sky,
        rider,
        carVisual,
        get cockpit() { return rider ? null : loadedCockpit; },
        rearWheels: carVisual.wheels.filter((wheel) => wheel.rear),
        rain,
        skids,
        roam,
        vehicleProbe,
        arcade,
        touchElement: touch.element,
        trafficView: null,
        dispose() {
          alive = false;
          roam?.setActive(false);
          venue.group.visible = false;
          rain.object.visible = false;
          sky.setActive(false);
          stage.reflection.height = 0;
          leaveRoom();
          if (active.trafficView) active.trafficView.group.visible = false;
          touch.dispose();
          stage.clearAoHidden();
          skids.clear();
          smoke.clear();
          sparks.clear();
          debris.clear();
        },
      };

      if (info.traffic !== 'none' && openWorld === null) {
        void loadTraffic(info.id).then((view) => {
          if (!view || !alive) return;
          view.group.visible = true;
          for (const object of [...view.glass, ...view.overlays]) stage.hideFromAo(object);
          active.trafficView = view;
        });
      }

      return active;
    },
    onMounted,
  );

  return {
    get current() { return switcher.current; },
    picturesReady: pictures.ready,
    switchTo(id) { return switcher.switchTo(id); },
  };
}
