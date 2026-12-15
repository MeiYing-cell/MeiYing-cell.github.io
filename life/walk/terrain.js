// Blender surface exchange. The beach stores X, inland distance and signed
// millimetre heights. Each cape stores signed XYZ in units of 1/64 metre.
import { useTerrain } from './land.js';

export function readTerrain(buffer) {
  const [version, width, height, count] = new Uint32Array(buffer, 0, 4);
  if (version !== 0x31414553) throw Error('Unrecognised coast surface');
  let offset = 16;
  function take(Type, n) {
    const a = new Type(buffer, offset, n);
    offset += a.byteLength;
    return a;
  }
  const grid = {
    across: take(Float32Array, width),
    inland: take(Float32Array, height),
    heights: take(Int16Array, width * height),
  };
  grid.capes = Array.from({ length: count }, () => {
    const [cols, rows, level, side] = take(Int16Array, 4);
    const xyz = take(Int16Array, cols * rows * 3);
    return { cols, rows, level, side, xyz };
  });
  if (offset !== buffer.byteLength) throw Error('Coastal mesh size mismatch');
  useTerrain(grid);
  return grid;
}
// Decode the optional transfer bundle. Fall back to the two independent
// mesh files on older browsers or when a CDN has an incomplete update.
export function unpackBay(bytes) {
  const header = new DataView(bytes);
  const count = header.getUint32(4, true);
  const end = 8 + count * 2;
  if (
    header.getUint32(0, true) !== 0x31594142 ||
    end + 12 >= bytes.byteLength ||
    header.getUint32(end, true) !== 0x46546c67 ||
    header.getUint32(end + 8, true) !== bytes.byteLength - end
  )
    throw Error('Incomplete coast package');
  const raw = new Uint8Array(bytes),
    words = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    words[i] = (raw[8 + i] | (raw[8 + count + i] << 8)) + (i < 3 ? 0 : words[i - 3]);
  }
  return [words.buffer, bytes.slice(end)];
}
export async function loadGeometry(loadReefs) {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const response = await fetch('materials/bay.pack');
      if (!response.ok) throw Error('Coast package unavailable');
      const stream = response.body.pipeThrough(new DecompressionStream('deflate'));
      const [grid, reefs] = unpackBay(await new Response(stream).arrayBuffer());
      return [readTerrain(grid), await loadReefs(reefs)];
    } catch {
      // The raw files also serve the editable Blender project.
    }
  }
  return Promise.all([loadTerrain(), loadReefs()]);
}
async function loadTerrain() {
  const response = await fetch('materials/coast.bin');
  if (!response.ok) throw Error('Cannot load the coastal mesh');
  return readTerrain(await response.arrayBuffer());
}
