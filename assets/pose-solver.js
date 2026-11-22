// Reduced-order evaluation of the spectral perfect-conductor sheet solve.
// Inputs x,y,z are mm; rx,ry,rz are degrees. Plate-local K is in A/m for a 1 A drive.
function unpack(text, type) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i=0; i<bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return new type(bytes.buffer);
}

export function preparePoseModel(data) {
  const r = data.radial;
  r.bz = unpack(r.bz, Float32Array);
  r.br = unpack(r.br, Float32Array);
  for (const plate of Object.values(data.plates)) {
    for (const channel of plate.channels) {
      for (const key of ['inverse', 'energy', 'scales']) channel[key] = unpack(channel[key], Float32Array);
      channel.arrows = unpack(channel.arrows, Int16Array);
    }
  }
  const rest = {x: 0, y: 0, z: 1.5, rx: 0, ry: 0, rz: 0};
  const baseline = evaluatePose(data, rest, -1);
  for (const [name, plate] of Object.entries(data.plates)) plate.rest = baseline[name].shielding_nH;
  return data;
}

export async function loadPoseModel() {
  const response = await fetch(new URL('pose-model.json', import.meta.url));
  if (!response.ok) throw new Error('Cannot load plate response model');
  return preparePoseModel(await response.json());
}

function dotRow(matrix, offset, vector) {
  let sum = 0;
  for (let i = 0; i < vector.length; i++) sum += matrix[offset + i] * vector[i];
  return sum;
}

function rotation(pose) {
  const [a,b,c] = [pose.rx,pose.ry,pose.rz].map(v => v * Math.PI / 180);
  const sx = Math.sin(a), cx = Math.cos(a), sy = Math.sin(b), cy = Math.cos(b);
  const sz = Math.sin(c), cz = Math.cos(c);
  return [cz*cy, cz*sy*sx-sz*cx, cz*sy*cx+sz*sx, sz*cy, sz*sy*sx+cz*cx,
          sz*sy*cx-cz*sx, -sy, cy*sx, cy*cx];
}

function incident(table, pose, rot, coil, xy) {
  const u = xy[0], v = xy[1];
  const x = rot[0]*u + rot[1]*v + pose.x - coil[0];
  const y = rot[3]*u + rot[4]*v + pose.y - coil[1];
  const z = rot[6]*u + rot[7]*v + pose.z;
  const radius = Math.hypot(x, y);
  const ir = radius/table.dr, iz = (z-table.z0)/table.dz;
  const i = Math.floor(ir), j = Math.floor(iz);
  const fr = ir-i, fz = iz-j;
  const index = j*table.nr+i;
  const blend = a => (1-fz)*((1-fr)*a[index] + fr*a[index+1])
                   + fz*((1-fr)*a[index+table.nr] + fr*a[index+table.nr+1]);
  return rot[8]*blend(table.bz) + (radius ? (x*rot[2]+y*rot[5])/radius*blend(table.br) : 0);
}

export function isValidPose(model, pose) {
  const state = [pose.x,pose.y,pose.z,pose.rx,pose.ry,pose.rz];
  return state.every((v,i) => Number.isFinite(v) && v >= model.ranges[i][0]-1e-8 && v <= model.ranges[i][1]+1e-8);
}

export function minimumClearance(model, pose) {
  const rot = rotation(pose);
  let gap = Infinity;
  for (const plate of Object.values(model.plates))
    for (const [u,v] of plate.outline) gap = Math.min(gap, pose.z + rot[6]*u + rot[7]*v);
  return gap;
}

export function evaluatePose(model, pose, activeCoilIndex = 0) {
  if (!isValidPose(model, pose)) throw new RangeError('Pose outside the validated range');
  const rank = model.rank;
  const rot = rotation(pose);
  const output = {};
  for (const [name, plate] of Object.entries(model.plates)) {
    const shielding = [], delta = [];
    // At equal phase in the linear PEC model, superpose the signed sheet
    // current vectors at each material point before computing a magnitude.
    const currents = activeCoilIndex === -1 ? [] : plate.sites.map(([x,y]) => [x,y,0,0]);
    for (let i = 0; i < plate.channels.length; i++) {
      const ch = plate.channels[i];
      const samples = ch.sample.map(xy => incident(model.radial, pose, rot, model.coils[i], xy));
      const coeff = new Float64Array(rank);
      for (let m=0; m<rank; m++) coeff[m] = dotRow(ch.inverse, m*samples.length, samples);
      let loss = 0;
      for (let m=0; m<rank; m++) loss += dotRow(ch.energy, m*rank, coeff) ** 2;
      shielding.push(loss);
      delta.push(plate.rest ? plate.rest[i]-loss : 0);
      if (i === activeCoilIndex || (activeCoilIndex === 'ring' && i < 6)) {
        const scaled = coeff.map((value,k) => value*ch.scales[k]);
        for (let p = 0; p < currents.length; p++) {
          currents[p][2] += dotRow(ch.arrows, 2*p*rank, scaled);
          currents[p][3] += dotRow(ch.arrows, (2*p+1)*rank, scaled);
        }
      }
    }
    output[name] = {delta_nH: delta, shielding_nH: shielding, currents};
  }
  return output;
}
