import type { Side } from './model';

export type Pose = { yaw: number; pitch: number; zoom: number; x: number; y: number };
export type Scene = { width: number; height: number; paperWidth: number; paperHeight: number };
export type Point = { x: number; y: number };

export const MIN_ZOOM = .65;
export const MAX_ZOOM = 2.5;
export const MAX_PITCH = 42;
const radians = Math.PI / 180;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const facing = (yaw: number): Side => ((yaw % 360 + 450) % 360 < 180 ? 'front' : 'back');
export const perspective = (scene: Scene) => Math.max(520, Math.hypot(scene.paperWidth, scene.paperHeight) * 1.8);

export function nextTurn(yaw: number) {
  const faceOn = Math.round(yaw / 180) * 180;
  return faceOn + (yaw < faceOn ? -180 : 180);
}

// Zoom and panning happen in screen space, after rotating and projecting the paper.
// Use the same order as the CSS transform to make every edge reachable without losing the note.
export function projectedBounds(pose: Pick<Pose, 'yaw' | 'pitch' | 'zoom'>, scene: Scene) {
  const yaw = pose.yaw * radians, pitch = pose.pitch * radians, camera = perspective(scene);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const corners = [-scene.paperWidth / 2, scene.paperWidth / 2].flatMap(x =>
    [-scene.paperHeight / 2, scene.paperHeight / 2].map(y => {
      const afterYawZ = -x * sy;
      const depth = y * sp + afterYawZ * cp;
      const scale = pose.zoom * camera / (camera - depth);
      return { x: x * cy * scale, y: (y * cp - afterYawZ * sp) * scale };
    }));
  return { left: Math.min(...corners.map(p => p.x)), right: Math.max(...corners.map(p => p.x)),
    top: Math.min(...corners.map(p => p.y)), bottom: Math.max(...corners.map(p => p.y)) };
}

export function constrainPose(pose: Pose, scene: Scene): Pose {
  const pitch = clamp(pose.pitch, -MAX_PITCH, MAX_PITCH);
  const zoom = clamp(pose.zoom, MIN_ZOOM, MAX_ZOOM);
  if (zoom <= 1 || !scene.width || !scene.height) return { ...pose, pitch, zoom, x: 0, y: 0 };
  const bounds = projectedBounds({ ...pose, pitch, zoom }, scene);
  const limit = (n: number, size: number, min: number, max: number) => {
    const inset = size / 2 - 12;
    return clamp(n, Math.min(0, inset - max), Math.max(0, -inset - min));
  };
  return { ...pose, pitch, zoom, x: limit(pose.x, scene.width, bounds.left, bounds.right),
    y: limit(pose.y, scene.height, bounds.top, bounds.bottom) };
}

export function pinchPose(start: Pose, from: Point, to: Point, scale: number, scene: Scene): Pose {
  const zoom = clamp(start.zoom * scale, MIN_ZOOM, MAX_ZOOM);
  const ratio = zoom / start.zoom;
  return constrainPose({ ...start, zoom, x: to.x - (from.x - start.x) * ratio,
    y: to.y - (from.y - start.y) * ratio }, scene);
}
