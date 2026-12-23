// Motion database search as a WebGPU compute shader.
// The CPU version (database.js, ported from orangeduck/Motion-Matching, MIT) prunes with bounding
// boxes. On the GPU every frame is simply scored in parallel: one pass finds the best frame of each
// block, a second reduces the blocks, and the winner is mapped back a frame or two later.
const BLOCK = 256; // frames per workgroup (64 lanes x 4)

const WGSL = /* wgsl */ `
struct Query { curr: i32, penalty: f32, frames: u32, blocks: u32, q: array<vec4f, 7> }
struct Best { cost: f32, frame: i32 }
@group(0) @binding(0) var<storage, read> features: array<vec4f>;   // 27 features + the kind of movement (0: too near a clip's end), 7 rows a frame
@group(0) @binding(1) var<uniform> query: Query;
@group(0) @binding(2) var<storage, read_write> best: array<Best>;
var<workgroup> lane: array<Best, 64>;

@compute @workgroup_size(64)
fn score(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  var b = Best(1e30, -1);
  for (var k = 0u; k < 4u; k++) {
    let f = wg.x * ${BLOCK}u + li * 4u + k;
    if (f >= query.frames) { break; }
    let row = f * 7u;
    let last = features[row + 6u];
    if (last.w != query.q[6].w || (query.curr >= 0 && abs(i32(f) - query.curr) < 20)) { continue; }
    var c = query.penalty;
    for (var r = 0u; r < 6u; r++) { let d = query.q[r] - features[row + r]; c += dot(d, d); }
    let d = query.q[6].xyz - last.xyz; c += dot(d, d);
    if (c < b.cost) { b = Best(c, i32(f)); }
  }
  lane[li] = b;
  workgroupBarrier();
  if (li == 0u) {
    for (var i = 1u; i < 64u; i++) { if (lane[i].cost < b.cost) { b = lane[i]; } }
    best[wg.x + 1u] = b;
  }
}

@compute @workgroup_size(1)
fn reduce() {
  var b = best[1];
  for (var i = 2u; i <= query.blocks; i++) { if (best[i].cost < b.cost) { b = best[i]; } }
  best[0] = b;
}`;

function ask() {
  const { device } = this, U = GPUBufferUsage, make = (size, usage) => device.createBuffer({ size, usage });
  this.query = make(128, U.UNIFORM | U.COPY_DST); this.best = make((this.blocks + 1) * 8, U.STORAGE | U.COPY_SRC); this.read = make(8, U.MAP_READ | U.COPY_DST);
  this.bind = device.createBindGroup({ layout: this.layout, entries: [this.features, this.query, this.best].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  this.head = new ArrayBuffer(128); this.f = new Float32Array(this.head); this.i = new Int32Array(this.head);
}

export class GpuSearch {
  // The same database asked for another body: the features and the programs are shared, the question and the answer are not.
  share() { const g = Object.create(GpuSearch.prototype); Object.assign(g, this, { busy: false, count: 0, ms: 0 }); ask.call(g); return g; }
  constructor(device, db) {
    this.device = device; this.db = db; this.busy = false; this.count = 0; this.ms = 0;
    const n = db.nframes, nf = db.nfeatures, F = new Float32Array(n * 28);
    for (let i = 0; i < n; i++) for (let j = 0; j < nf; j++) F[i * 28 + j] = db.features[i * nf + j];
    for (let r = 0; r < db.rangeStarts.length; r++) for (let i = db.rangeStarts[r]; i < db.rangeStops[r] - 20; i++) F[i * 28 + 27] = db.ok && !db.ok[i] ? 0 : db.rangeTags ? db.rangeTags[r] : 1;
    this.blocks = Math.ceil(n / BLOCK);
    const U = GPUBufferUsage, make = (size, usage) => device.createBuffer({ size, usage });
    this.features = make(F.byteLength, U.STORAGE | U.COPY_DST); device.queue.writeBuffer(this.features, 0, F);
    const module = device.createShaderModule({ label: 'motion search', code: WGSL });
    const layout = this.layout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }] });
    const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const pipe = (entryPoint) => device.createComputePipeline({ layout: pl, compute: { module, entryPoint } });
    this.score = pipe('score'); this.reduce = pipe('reduce');
    ask.call(this);
  }

  // query: denormalized features. Resolves { index, cost }.
  async search(query, curr, transitionCost = 0, tag = 1) {
    const { db, device, f, i } = this, t0 = performance.now();
    this.busy = true;
    try {
      i[0] = curr; f[1] = transitionCost; i[2] = db.nframes; i[3] = this.blocks;
      for (let j = 0; j < db.nfeatures; j++) f[4 + j] = (query[j] - db.featOffset[j]) / db.featScale[j];
      f[31] = db.rangeTags ? tag : 1;
      device.queue.writeBuffer(this.query, 0, this.head);
      const enc = device.createCommandEncoder({ label: 'motion search' }), p = enc.beginComputePass();
      p.setBindGroup(0, this.bind);
      p.setPipeline(this.score); p.dispatchWorkgroups(this.blocks);
      p.setPipeline(this.reduce); p.dispatchWorkgroups(1);
      p.end();
      enc.copyBufferToBuffer(this.best, 0, this.read, 0, 8);
      device.queue.submit([enc.finish()]);
      await this.read.mapAsync(GPUMapMode.READ);
      const r = this.read.getMappedRange().slice(0); this.read.unmap();
      this.count++; this.ms = performance.now() - t0;
      return { index: new Int32Array(r)[1], cost: new Float32Array(r)[0] };
    } finally { this.busy = false; }
  }
}
