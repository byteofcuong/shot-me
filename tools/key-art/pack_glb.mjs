/**
 * Shrinks the players' models for the web: small integers instead of floats, then meshopt compression.
 *
 *   node tools/key-art/pack_glb.mjs OUT      reads OUT/glb/*.glb, writes apps/web/src/assets/players/*.glb
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptEncoder } from "meshoptimizer";

await MeshoptEncoder.ready;
const SIZE = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const ARRAY = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const DARKEST = 0.22; // the baked shadow never goes blacker than this
const COARSE = 4; // places in steps of a quarter millimetre

function read(file) {
  const b = readFileSync(file);
  const jsonLength = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLength).toString("utf8"));
  const bin = b.subarray(28 + jsonLength);
  const values = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const A = ARRAY[a.componentType];
    const from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const n = a.count * SIZE[a.type];
    return new A(bin.buffer.slice(bin.byteOffset + from, bin.byteOffset + from + n * A.BYTES_PER_ELEMENT));
  };
  return { json, values };
}

function pack({ json, values }) {
  const chunks = [];
  let length = 0;
  let raw = 0;
  const views = [];
  const accessors = [];
  const store = (packed, count, stride, mode, filter) => {
    views.push({
      buffer: 1,
      byteOffset: raw,
      byteLength: count * stride,
      ...(mode === "ATTRIBUTES" && { byteStride: stride }),
      extensions: {
        EXT_meshopt_compression: { buffer: 0, byteOffset: length, byteLength: packed.length, byteStride: stride, count, mode, ...(filter && { filter }) },
      },
    });
    const padded = Buffer.alloc(Math.ceil(packed.length / 4) * 4);
    padded.set(packed);
    chunks.push(padded);
    length += padded.length;
    raw += Math.ceil((count * stride) / 4) * 4;
    return views.length - 1;
  };
  const accessor = (a) => accessors.push(a) - 1;

  // One scale for the whole figure, so the parts still meet.
  const parts = json.meshes[0].primitives.map((p) => ({ p, at: values(p.attributes.POSITION) }));
  const reach = parts.reduce((m, { at }) => at.reduce((k, x) => Math.max(k, Math.abs(x)), m), 0) * 1.001; // room to round up
  const primitives = parts.map(({ p, at }) => {
    const n = at.length / 3;
    const normal = values(p.attributes.NORMAL);
    const shade = values(p.attributes.COLOR_0);
    const most = { Uint8Array: 255, Uint16Array: 65535, Float32Array: 1 }[shade.constructor.name];
    const [remap, unique] = MeshoptEncoder.reorderMesh(new Uint32Array(values(p.indices)), true, true);
    const index = new Uint32Array(values(p.indices)).map((i) => remap[i]);
    const place = new Int16Array(unique * 4);
    const turn = new Float32Array(unique * 4);
    const tone = new Uint8Array(unique * 4);
    const wide = shade.length / n;
    for (let i = 0; i < n; i++) {
      const to = remap[i];
      if (to === 0xffffffff) continue;
      for (let k = 0; k < 3; k++) {
        place[to * 4 + k] = Math.round(((at[i * 3 + k] / reach) * 32767) / COARSE) * COARSE;
        turn[to * 4 + k] = normal[i * 3 + k];
        tone[to * 4 + k] = Math.round(Math.max(DARKEST, shade[i * wide] / most) * 51) * 5;
      }
      tone[to * 4 + 3] = 255;
    }
    const lo = [0, 1, 2].map((k) => extreme(place, k, Math.min));
    const hi = [0, 1, 2].map((k) => extreme(place, k, Math.max));
    const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const attr = (data, stride, filter) => store(MeshoptEncoder.encodeVertexBuffer(bytes(data), unique, stride), unique, stride, "ATTRIBUTES", filter);
    const small = unique < 65536;
    const width = small ? 2 : 4;
    const list = small ? new Uint16Array(index) : index;
    return {
      attributes: {
        POSITION: accessor({ bufferView: attr(place, 8), componentType: 5122, normalized: true, count: unique, type: "VEC3", min: lo, max: hi }),
        // 11 bits: fewer show as bands in the reflections on a helmet.
        NORMAL: accessor({ bufferView: attr(MeshoptEncoder.encodeFilterOct(turn, unique, 8, 11), 8, "OCTAHEDRAL"), componentType: 5122, normalized: true, count: unique, type: "VEC3" }),
        COLOR_0: accessor({ bufferView: attr(tone, 4), componentType: 5121, normalized: true, count: unique, type: "VEC4" }),
      },
      indices: accessor({
        bufferView: store(MeshoptEncoder.encodeIndexBuffer(bytes(list), list.length, width), list.length, width, "TRIANGLES"),
        componentType: small ? 5123 : 5125,
        count: list.length,
        type: "SCALAR",
      }),
      material: p.material,
    };
  });

  const out = {
    asset: { version: "2.0", generator: "shot-me tools/key-art" },
    extensionsUsed: ["EXT_meshopt_compression", "KHR_mesh_quantization"],
    extensionsRequired: ["EXT_meshopt_compression", "KHR_mesh_quantization"],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, scale: [reach, reach, reach] }],
    meshes: [{ primitives }],
    materials: json.materials.map((m) => ({ name: m.name.split(".")[0] })),
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: length }, { byteLength: raw, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  };
  const text = Buffer.from(JSON.stringify(out));
  const body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const head = Buffer.alloc(20);
  head.write("glTF", 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + body.length + length, 8);
  head.writeUInt32LE(body.length, 12);
  head.write("JSON", 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(length, 0);
  binHead.write("BIN\0", 4);
  return Buffer.concat([head, body, binHead, ...chunks]);
}

function extreme(a, k, pick) {
  let x = a[k];
  for (let i = k; i < a.length; i += 4) x = pick(x, a[i]);
  return x;
}

const from = join(process.argv[2], "glb");
const to = fileURLToPath(new URL("../../apps/web/src/assets/players/", import.meta.url));
mkdirSync(to, { recursive: true });
for (const name of readdirSync(from).filter((f) => f.endsWith(".glb"))) {
  const packed = pack(read(join(from, name)));
  writeFileSync(join(to, name), packed);
  console.log(name, `${Math.round(packed.length / 1024)} KB`);
}
