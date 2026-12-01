import type * as THREE from 'three';

function findHandNode(root: THREE.Object3D, pattern: RegExp): THREE.Object3D | undefined {
  let matched: THREE.Object3D | undefined;
  root.traverse((child) => {
    if (!matched && pattern.test(child.name)) {
      matched = child;
    }
  });
  return matched;
}

/**
 * Updates watch hour, minute, and sweep second hands around local +Z (dial center)
 * to reflect the provided wall-clock time. Returns true if any watch hand node was found.
 */
export function updateWatchHands(root: THREE.Object3D, date: Date = new Date()): boolean {
  const hourHand = findHandNode(root, /watchhourhand|hour[_-]?hand/i);
  const minuteHand = findHandNode(root, /watchminutehand|minute[_-]?hand/i);
  const secondHand = findHandNode(root, /watchsecondhand|second[_-]?hand/i);

  if (!hourHand && !minuteHand && !secondHand) {
    return false;
  }

  const seconds = date.getSeconds() + date.getMilliseconds() / 1000;
  const minutes = date.getMinutes() + seconds / 60;
  const hours = (date.getHours() % 12) + minutes / 60;

  if (hourHand) {
    hourHand.rotation.z = -(hours / 12) * Math.PI * 2;
  }
  if (minuteHand) {
    minuteHand.rotation.z = -(minutes / 60) * Math.PI * 2;
  }
  if (secondHand) {
    secondHand.rotation.z = -(seconds / 60) * Math.PI * 2;
  }

  return true;
}
