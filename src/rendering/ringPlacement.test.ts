import type { HandLandmarkerResult } from '@mediapipe/tasks-vision';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeFingerAnchor, EXPECTED_LANDMARK_COUNT, extractJewelryFrame } from '../tracking';
import { computePlacementTransform, computeRingTransformFromAnchor } from './ringPlacement';

function createBackOfHandLandmarks(handedness: 'Right' | 'Left') {
  const landmarks = Array.from({ length: EXPECTED_LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[0] = { x: 0.5, y: 0.85, z: 0, visibility: 1 };
  if (handedness === 'Right') {
    landmarks[5] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
    landmarks[17] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };
  } else {
    landmarks[5] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };
    landmarks[17] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
  }

  // Ring finger pointing straight up through center (0.5, 0.5)
  landmarks[13] = { x: 0.5, y: 0.55, z: 0, visibility: 1 };
  landmarks[14] = { x: 0.5, y: 0.42, z: 0, visibility: 1 };

  return landmarks;
}

describe('computeRingTransformFromAnchor', () => {
  it('orients local +Y along the finger and local +Z toward the camera for both Right and Left dorsal hands', () => {
    for (const handedness of ['Right', 'Left'] as const) {
      const anchor = computeFingerAnchor(createBackOfHandLandmarks(handedness), {
        finger: 'ring',
        handedness,
      });
      expect(anchor).not.toBeNull();
      if (!anchor) {
        continue;
      }

      const transform = computeRingTransformFromAnchor(anchor, {
        videoWidth: 1280,
        videoHeight: 720,
        canvasWidth: 800,
        canvasHeight: 600,
        mirrored: false,
      });

      expect(transform).not.toBeNull();
      if (!transform) {
        continue;
      }

      const quat = new THREE.Quaternion(...transform.quaternion);
      expect(quat.length()).toBeCloseTo(1, 5);

      const localY = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
      const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);

      expect(localY.y).toBeGreaterThan(0.95);
      expect(localZ.z).toBeGreaterThan(0.95);
    }
  });

  it('mirrors horizontal scene position when front camera mirroring is active', () => {
    const landmarks = createBackOfHandLandmarks('Right');
    landmarks[13] = { x: 0.25, y: 0.5, z: 0, visibility: 1 };
    landmarks[14] = { x: 0.25, y: 0.35, z: 0, visibility: 1 };

    const anchor = computeFingerAnchor(landmarks, { finger: 'ring', handedness: 'Right' });
    expect(anchor).not.toBeNull();
    if (!anchor) {
      return;
    }

    const unmirrored = computeRingTransformFromAnchor(anchor, {
      videoWidth: 640,
      videoHeight: 480,
      canvasWidth: 640,
      canvasHeight: 480,
      mirrored: false,
    });
    const mirrored = computeRingTransformFromAnchor(anchor, {
      videoWidth: 640,
      videoHeight: 480,
      canvasWidth: 640,
      canvasHeight: 480,
      mirrored: true,
    });

    expect(unmirrored?.position.x).toBeCloseTo(-160, 2);
    expect(mirrored?.position.x).toBeCloseTo(160, 2);
  });

  it('scales ring diameter proportionally with fitScale and clamps extreme values', () => {
    const anchor = computeFingerAnchor(createBackOfHandLandmarks('Right'), {
      finger: 'ring',
      handedness: 'Right',
    });
    expect(anchor).not.toBeNull();
    if (!anchor) {
      return;
    }

    const viewport = {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 800,
      canvasHeight: 600,
      mirrored: false,
    };

    const base = computeRingTransformFromAnchor(anchor, viewport, { fitScale: 1 });
    const larger = computeRingTransformFromAnchor(anchor, viewport, { fitScale: 1.25 });
    const clampedHigh = computeRingTransformFromAnchor(anchor, viewport, { fitScale: 20 });

    expect(base).not.toBeNull();
    expect(larger).not.toBeNull();
    if (!base || !larger || !clampedHigh) {
      return;
    }

    expect(larger.uniformScale).toBeCloseTo(base.uniformScale * 1.25, 4);
    expect(clampedHigh.uniformScale).toBe(240);
  });

  it('returns null when viewport dimensions are zero', () => {
    const anchor = computeFingerAnchor(createBackOfHandLandmarks('Right'), {
      finger: 'ring',
      handedness: 'Right',
    });
    expect(anchor).not.toBeNull();
    if (!anchor) {
      return;
    }

    expect(
      computeRingTransformFromAnchor(anchor, {
        videoWidth: 0,
        videoHeight: 720,
        canvasWidth: 800,
        canvasHeight: 600,
        mirrored: false,
      }),
    ).toBeNull();
  });

  it('faces crown away (-Z) on palm-up view and mirrors dorsal tilt accurately on front camera', () => {
    // Swap index (5) & pinky (17) to represent a physical Right hand palm-up facing camera
    const palmUpRight = createBackOfHandLandmarks('Right');
    palmUpRight[5] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };
    palmUpRight[17] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };

    const palmAnchor = computeFingerAnchor(palmUpRight, { finger: 'ring', handedness: 'Right' });
    expect(palmAnchor).not.toBeNull();
    if (!palmAnchor) {
      return;
    }

    const palmTransform = computeRingTransformFromAnchor(palmAnchor, {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 800,
      canvasHeight: 600,
      mirrored: false,
    });
    expect(palmTransform).not.toBeNull();
    if (!palmTransform) {
      return;
    }
    const palmZ = new THREE.Vector3(0, 0, 1).applyQuaternion(
      new THREE.Quaternion(...palmTransform.quaternion),
    );
    expect(palmZ.z).toBeLessThan(-0.95);

    // 45-degree screen-space finger on 16:9 webcam under mirrored front camera
    const tiltedDorsal = createBackOfHandLandmarks('Right');
    const aspect = 720 / 1280;
    tiltedDorsal[13] = { x: 0.5, y: 0.55, z: 0, visibility: 1 };
    tiltedDorsal[14] = { x: 0.5 + 0.08, y: 0.55 - 0.08 / aspect, z: 0, visibility: 1 };

    const mirroredAnchor = computeFingerAnchor(tiltedDorsal, {
      finger: 'ring',
      handedness: 'Right',
      videoAspectRatio: aspect,
    });
    expect(mirroredAnchor).not.toBeNull();
    if (!mirroredAnchor) {
      return;
    }

    const mirroredTransform = computeRingTransformFromAnchor(mirroredAnchor, {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 800,
      canvasHeight: 600,
      mirrored: true,
    });
    expect(mirroredTransform).not.toBeNull();
    if (!mirroredTransform) {
      return;
    }
    const quatMirrored = new THREE.Quaternion(...mirroredTransform.quaternion);
    const localY = new THREE.Vector3(0, 1, 0).applyQuaternion(quatMirrored);
    const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(quatMirrored);

    // Raw right-tilt mirrors to (-X, +Y) on screen at exact 45 deg, crown stays facing viewer (+Z)
    expect(localY.x).toBeCloseTo(-Math.SQRT1_2, 3);
    expect(localY.y).toBeCloseTo(Math.SQRT1_2, 3);
    expect(localZ.z).toBeGreaterThan(0.95);
  });

  it('applies 3D anchorOffset along local finger axes', () => {
    const anchor = computeFingerAnchor(createBackOfHandLandmarks('Right'), {
      finger: 'ring',
      handedness: 'Right',
    });
    expect(anchor).not.toBeNull();
    if (!anchor) {
      return;
    }

    const viewport = {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 800,
      canvasHeight: 600,
      mirrored: false,
    };

    const base = computeRingTransformFromAnchor(anchor, viewport);
    const shifted = computeRingTransformFromAnchor(anchor, viewport, {
      anchorOffset: { x: 0.1, y: 0.2, z: 0.15 },
    });

    expect(base).not.toBeNull();
    expect(shifted).not.toBeNull();
    if (!base || !shifted) {
      return;
    }

    expect(shifted.position.y).toBeGreaterThan(base.position.y);
    expect(shifted.position.x).toBeGreaterThan(base.position.x);
    expect(shifted.position.z).toBeGreaterThan(base.position.z);
  });

  it('keeps local +X right-handed and +Z facing viewer across ring, bracelet, watch, and watch-set on un-mirrored MediaPipe Left/Right hands', () => {
    const categories = ['ring', 'bracelet', 'watch', 'watch-set'] as const;

    for (const handedness of ['Right', 'Left'] as const) {
      const landmarks = createBackOfHandLandmarks(handedness);
      landmarks[9] = { x: 0.5, y: 0.54, z: 0, visibility: 1 };
      landmarks[10] = { x: 0.5, y: 0.42, z: 0, visibility: 1 };

      const detection = {
        kind: 'hand' as const,
        result: {
          landmarks: [landmarks],
          worldLandmarks: [[]],
          handedness: [
            [{ categoryName: handedness, displayName: handedness, score: 0.99, index: 0 }],
          ],
          handednesses: [],
        } as unknown as HandLandmarkerResult,
      };

      for (const category of categories) {
        const frame = extractJewelryFrame(detection, 1000, {
          category,
          targetFinger: 'ring',
          braceletStackCount: 2,
          companionAssets: [
            {
              id: 'c1',
              name: 'Companion',
              modelUrl: '/assets/bracelets/tennis-bangle.glb',
              materialPreset: 'white-gold',
              scale: 1,
              axialOffset: -0.25,
            },
          ],
          unmirroredVideo: true,
        });

        expect(frame).not.toBeNull();
        const primaryAnchor = frame?.anchors[0];
        expect(primaryAnchor).toBeDefined();
        if (!primaryAnchor) {
          continue;
        }

        for (const mirrored of [false, true]) {
          const transform = computePlacementTransform(primaryAnchor, {
            videoWidth: 1280,
            videoHeight: 720,
            canvasWidth: 800,
            canvasHeight: 600,
            mirrored,
          });
          expect(transform).not.toBeNull();
          if (!transform) {
            continue;
          }

          const quat = new THREE.Quaternion(...transform.quaternion);
          const localX = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
          const localY = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
          const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);

          // Local +Z faces viewer (watch dial / ring gem), local +X stays right (crown at 3 o'clock, not mirrored)
          expect(localX.x).toBeGreaterThan(0.95);
          expect(localY.y).toBeGreaterThan(0.95);
          expect(localZ.z).toBeGreaterThan(0.95);
        }
      }
    }
  });

  it('preserves cover-cropped coordinates and scale on mobile portrait (360x480) viewports for both portrait (720x1280) and landscape (1280x720) camera streams', () => {
    const portraitLandmarks = createBackOfHandLandmarks('Right');
    const portraitAspect = 1280 / 720;
    // Vertical vs horizontal palm width on a 720x1280 portrait stream (scale: 0.2 of imageWidth)
    portraitLandmarks[5] = { x: 0.35, y: 0.45, z: 0, visibility: 1 };
    portraitLandmarks[17] = { x: 0.55, y: 0.45, z: 0, visibility: 1 };
    portraitLandmarks[13] = { x: 0.48, y: 0.43, z: 0, visibility: 1 };
    portraitLandmarks[14] = { x: 0.48, y: 0.36, z: 0, visibility: 1 };

    const anchorPortraitCam = computeFingerAnchor(portraitLandmarks, {
      finger: 'ring',
      handedness: 'Right',
      videoAspectRatio: portraitAspect,
    });
    expect(anchorPortraitCam).not.toBeNull();
    if (!anchorPortraitCam) {
      return;
    }

    // In 360x480 box with 720x1280 stream: coverScale = 0.5 -> rendered = 360x640, offsetY = -80
    // Expected screen x for ring center (0.48): 0.48 * 360 = 172.8 -> sceneX = 172.8 - 180 = -7.2
    // Expected screen y for ring center (0.43 + (0.36-0.43)*0.38 = 0.4034): 0.4034*640 - 80 = 178.176 -> sceneY = 240 - 178.176 = 61.824
    const portraitRear = computeRingTransformFromAnchor(anchorPortraitCam, {
      videoWidth: 720,
      videoHeight: 1280,
      canvasWidth: 360,
      canvasHeight: 480,
      mirrored: false,
    });
    expect(portraitRear).not.toBeNull();
    expect(portraitRear?.position.x).toBeCloseTo(-7.2, 2);
    expect(portraitRear?.position.y).toBeCloseTo(61.824, 2);
    expect(portraitRear?.uniformScale).toBeCloseTo(0.2 * 360 * 0.255, 2);

    // Front camera mirrors normalized X cleanly on portrait viewport
    const portraitFront = computeRingTransformFromAnchor(anchorPortraitCam, {
      videoWidth: 720,
      videoHeight: 1280,
      canvasWidth: 360,
      canvasHeight: 480,
      mirrored: true,
    });
    expect(portraitFront?.position.x).toBeCloseTo(7.2, 2);
    expect(portraitFront?.position.y).toBeCloseTo(61.824, 2);

    // Landscape 1280x720 stream cropped into 360x480 portrait box: coverScale = 480/720 = 2/3, rendered = 853.333x480
    const landscapeAspect = 720 / 1280;
    const landscapeAnchor = computeFingerAnchor(portraitLandmarks, {
      finger: 'ring',
      handedness: 'Right',
      videoAspectRatio: landscapeAspect,
    });
    expect(landscapeAnchor).not.toBeNull();
    if (!landscapeAnchor) {
      return;
    }
    const landscapeCroppedMobile = computeRingTransformFromAnchor(landscapeAnchor, {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 360,
      canvasHeight: 480,
      mirrored: false,
    });
    expect(landscapeCroppedMobile).not.toBeNull();
    const expectedRenderedWidth = 1280 * (480 / 720);
    const expectedOffsetX = (360 - expectedRenderedWidth) * 0.5;
    expect(landscapeCroppedMobile?.position.x).toBeCloseTo(
      0.48 * expectedRenderedWidth + expectedOffsetX - 180,
      2,
    );
    expect(landscapeCroppedMobile?.position.y).toBeCloseTo(240 - 0.4034 * 480, 2);
  });
});
