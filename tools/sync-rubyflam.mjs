// Rubyflam の既存classic生成器を再利用する。runtimeでの通信は行わない。
// node tools/sync-rubyflam.mjs <固定commitのRubyflam checkout>
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFile,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const begin="    // BEGIN RUBYFLAM GENERATED CLASSIC\n";
const end="    // END RUBYFLAM GENERATED CLASSIC\n";
const lf=s=>s.replace(/\r\n/g,"\n");
export function gitBlob(value){
  const b=Buffer.isBuffer(value)?value:Buffer.from(value,"utf8");
  return createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
}
function range(source){
  const a=source.indexOf(begin),b=source.indexOf(end);
  assert.ok(a>=0&&b>a&&source.indexOf(begin,a+begin.length)===-1&&source.indexOf(end,b+end.length)===-1,"生成範囲が一意でない");
  return [a+begin.length,b];
}
export function extractClassic(source){const [a,b]=range(source);return source.slice(a,b);}
export async function verifyEmbedded(rootDir=root){
  const m=JSON.parse(await readFile(join(rootDir,"runtime/manifest.json"),"utf8"));
  const module=m.modules.find(x=>x.id==="transform-shared");
  const source=lf(await readFile(join(rootDir,module.path),"utf8"));
  const payload=extractClassic(source);
  assert.equal(module.rubyflamSource.repository,"kinoko34077/rubyflam");
  assert.match(module.rubyflamSource.commit,/^[a-f0-9]{40}$/);
  for(const path of ["src/index.js","src/output.js","LICENSE","tools/build-classic.mjs","package.json"]) assert.match(module.rubyflamSource.files[path],/^[a-f0-9]{40}$/);
  assert.equal(gitBlob(payload),module.rubyflamSource.classic.gitBlob,"埋込生成物のblob不一致");
  assert.equal(Buffer.byteLength(payload),module.rubyflamSource.classic.byteLength);
  assert.equal(gitBlob(source),module.gitBlob);
  assert.equal(Buffer.byteLength(source),module.byteLength);
  return {source,payload,module};
}
async function sync(checkout){
  const m=JSON.parse(await readFile(join(root,"runtime/manifest.json"),"utf8"));
  const module=m.modules.find(x=>x.id==="transform-shared");
  const lock=module.rubyflamSource;
  assert.equal(lock.repository,"kinoko34077/rubyflam");
  assert.equal(execFileSync("git",["-C",checkout,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),lock.commit,"固定commitのcheckoutが必要");
  // 固定された生成器とその全ローカル入力のbytesを確認してから実行。
  for(const path of ["src/index.js","src/output.js","LICENSE","tools/build-classic.mjs","package.json"]){
    const actual=await readFile(join(checkout,path));
    assert.equal(gitBlob(actual),lock.files[path],path+" が固定blobと異なる");
  }
  const {buildClassic}=await import(pathToFileURL(join(checkout,"tools/build-classic.mjs")).href);
  const classic=await buildClassic();
  assert.equal(gitBlob(classic),lock.classic.gitBlob,"生成物が受入済み固定blobと異なる");
  const path=join(root,module.path),source=lf(await readFile(path,"utf8"));
  const [a,b]=range(source);
  const next=source.slice(0,a)+classic+source.slice(b);
  assert.equal(gitBlob(next),module.gitBlob,"合成runtimeが固定manifestと異なる");
  assert.equal(Buffer.byteLength(next),module.byteLength);
  await writeFile(path,next,"utf8");
  await verifyEmbedded();
  console.log("Rubyflam固定生成物の再現・照合成功");
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  assert.ok(process.argv[2],"固定commitのRubyflam checkoutを指定");
  await sync(resolve(process.argv[2]));
}
