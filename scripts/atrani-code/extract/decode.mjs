import fs from 'fs';
import {MeshoptDecoder} from 'meshoptimizer';
await MeshoptDecoder.ready;
const f=fs.readFileSync(process.argv[2]);
const jl=f.readUInt32LE(12); const j=JSON.parse(f.slice(20,20+jl).toString());
const bin=f.slice(20+jl+8);
const bvCache={};
function bv(i){ if(bvCache[i])return bvCache[i]; const v=j.bufferViews[i]; const e=v.extensions?.EXT_meshopt_compression;
  if(e){const out=new Uint8Array(e.count*e.byteStride); MeshoptDecoder.decodeGltfBuffer(out,e.count,e.byteStride,new Uint8Array(bin.buffer,bin.byteOffset+(e.byteOffset||0),e.byteLength),e.mode,e.filter); return bvCache[i]={d:out,stride:e.byteStride};}
  return bvCache[i]={d:new Uint8Array(bin.buffer,bin.byteOffset+(v.byteOffset||0),v.byteLength),stride:v.byteStride||0};}
const CT={5120:[Int8Array,1,127],5121:[Uint8Array,1,255],5122:[Int16Array,2,32767],5123:[Uint16Array,2,65535],5125:[Uint32Array,4,1],5126:[Float32Array,4,1]};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function acc(i){const a=j.accessors[i];const {d,stride}=bv(a.bufferView);const [T,sz,mx]=CT[a.componentType];const n=NC[a.type];const st=stride||sz*n;
  const out=new Float32Array(a.count*n);const dv=new DataView(d.buffer,d.byteOffset,d.byteLength);
  const get={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType];
  for(let k=0;k<a.count;k++)for(let c=0;c<n;c++){let v=dv[get]((a.byteOffset||0)+k*st+c*sz,true); if(a.normalized)v=Math.max(v/mx,-1); out[k*n+c]=v;}
  return out;}
for(const node of j.nodes){ if(node.mesh===undefined)continue; const p=j.meshes[node.mesh].primitives[0];
  const pos=acc(p.attributes.POSITION); const col=acc(p.attributes.COLOR_0); const idx=acc(p.indices);
  const s=node.scale||[1,1,1],t=node.translation||[0,0,0];
  if(node.rotation&&node.name.startsWith('boat'))continue;
  for(let k=0;k<pos.length;k+=3){pos[k]=pos[k]*s[0]+t[0];pos[k+1]=pos[k+1]*s[1]+t[1];pos[k+2]=pos[k+2]*s[2]+t[2];}
  const nc=col.length/(pos.length/3);
  fs.writeFileSync(`out/${node.name}.pos.f32`,Buffer.from(pos.buffer)); fs.writeFileSync(`out/${node.name}.col.f32`,Buffer.from(col.buffer)); fs.writeFileSync(`out/${node.name}.idx.u32`,Buffer.from(new Uint32Array(idx).buffer));
  let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(let k=0;k<pos.length;k++){mn[k%3]=Math.min(mn[k%3],pos[k]);mx[k%3]=Math.max(mx[k%3],pos[k]);}
  console.log(node.name,pos.length/3,idx.length/3,'colcomp',nc,mn.map(v=>v.toFixed(1)),mx.map(v=>v.toFixed(1)));
}
