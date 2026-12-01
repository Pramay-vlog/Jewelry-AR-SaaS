import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LIGHTING_PRESETS, type LightingPresetId } from './presets';

export interface StudioSceneHandles {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  applyLighting: (presetId: LightingPresetId) => void;
  disposeEnvironment: () => void;
}

export function createStudioSceneHandles(canvas: HTMLCanvasElement): StudioSceneHandles {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  const envRenderTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
  scene.environment = envRenderTarget.texture;
  roomEnvironment.dispose();
  pmremGenerator.dispose();

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(150, 260, 420);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xfff4dc, 0.65);
  fillLight.position.set(-220, -140, 260);
  scene.add(fillLight);

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
  scene.add(ambientLight);

  const applyLighting = (presetId: LightingPresetId) => {
    const preset = LIGHTING_PRESETS[presetId];
    renderer.toneMappingExposure = preset.exposure;
    keyLight.color.set(preset.keyColorHex);
    keyLight.intensity = preset.keyIntensity;
    fillLight.color.set(preset.fillColorHex);
    fillLight.intensity = preset.fillIntensity;
    ambientLight.intensity = preset.ambientIntensity;
  };

  applyLighting('studio');

  return {
    renderer,
    scene,
    applyLighting,
    disposeEnvironment() {
      envRenderTarget.dispose();
      scene.environment = null;
      renderer.dispose();
    },
  };
}
