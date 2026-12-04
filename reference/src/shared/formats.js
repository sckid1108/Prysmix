export const FORMAT_GROUPS = {
  nativeImage: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico'],
  magickImage: ['tiff', 'tif', 'psd', 'exr', 'hdr', 'heic', 'heif', 'avif', 'tga', 'dds', 'raw', 'cr2', 'nef', 'arw', 'dng', 'pcx', 'ppm', 'pgm', 'pbm', 'xcf'],
  mesh3d: ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply', '3ds', 'dae', 'usdz'],
  cad3d: ['step', 'stp', 'iges', 'igs', 'brep'],
  video: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'ogv', 'm4v'],
  audio: ['mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'opus']
};

export const ALL_EXTENSIONS = new Set([
  ...FORMAT_GROUPS.nativeImage,
  ...FORMAT_GROUPS.magickImage,
  ...FORMAT_GROUPS.mesh3d,
  ...FORMAT_GROUPS.cad3d,
  ...FORMAT_GROUPS.video,
  ...FORMAT_GROUPS.audio
]);

export function getExtension(filePath) {
  const idx = filePath.lastIndexOf('.');
  return idx === -1 ? '' : filePath.slice(idx + 1).toLowerCase();
}

export function classifyFile(filePath) {
  const ext = getExtension(filePath);
  if (FORMAT_GROUPS.nativeImage.includes(ext)) return 'native-image';
  if (FORMAT_GROUPS.magickImage.includes(ext)) return 'magick-image';
  if (FORMAT_GROUPS.mesh3d.includes(ext)) return 'mesh-3d';
  if (FORMAT_GROUPS.cad3d.includes(ext)) return 'cad-3d';
  if (FORMAT_GROUPS.video.includes(ext)) return 'video';
  if (FORMAT_GROUPS.audio.includes(ext)) return 'audio';
  return null;
}

export function isSupportedFile(filePath) {
  return ALL_EXTENSIONS.has(getExtension(filePath));
}
