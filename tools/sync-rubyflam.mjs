// Rubyflam の既存classic生成器を再利用する。runtimeでの通信は行わない。
// node tools/sync-rubyflam.mjs <固定commitのRubyflam checkout> [--update <新しいfull SHA>]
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
const inputs=["src/index.js","src/output.js","LICENSE","tools/build-classic.mjs","package.json"];
const fullSha=/^[a-f0-9]{40}$/;
const git=(checkout,...args)=>execFileSync("git",["-C",checkout,...args],{encoding:"utf8"}).trim();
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
  assert.match(module.rubyflamSource.commit,fullSha);
  for(const path of inputs) assert.match(module.rubyflamSource.files[path],fullSha);
  assert.equal(gitBlob(payload),module.rubyflamSource.classic.gitBlob,"埋込生成物のblob不一致");
  assert.equal(Buffer.byteLength(payload),module.rubyflamSource.classic.byteLength);
  assert.equal(gitBlob(source),module.gitBlob);
  assert.equal(Buffer.byteLength(source),module.byteLength);
  return {source,payload,module};
}
async function sync(checkout,updateCommit){
  const manifestPath=join(root,"runtime/manifest.json");
  const manifestText=await readFile(manifestPath,"utf8");
  const m=JSON.parse(manifestText);
  const module=m.modules.find(x=>x.id==="transform-shared");
  const lock=module.rubyflamSource;
  assert.equal(lock.repository,"kinoko34077/rubyflam");
  if(updateCommit!==undefined) assert.match(updateCommit,fullSha,"更新先はfull commit SHAで指定");
  const commit=updateCommit??lock.commit;
  const updating=commit!==lock.commit;
  assert.equal(git(checkout,"rev-parse","HEAD"),commit,"指定commitのcheckoutが必要");
  // 新版採用は既存の受入済み合成runtimeが正しい状態からだけ行う。
  // 同じ固定版を復元する既存経路は、生成範囲の破損からも復旧可能。
  if(updating) await verifyEmbedded();
  const path=join(root,module.path);
  const original=await readFile(path,"utf8");
  const source=lf(original);
  const [a,b]=range(source);
  const files={};
  for(const name of inputs){
    const actual=await readFile(join(checkout,name));
    const pinned=updating?git(checkout,"rev-parse","--verify",commit+":"+name):lock.files[name];
    assert.match(pinned,fullSha);
    assert.equal(gitBlob(actual),pinned,name+" が固定blobと異なる");
    files[name]=pinned;
  }
  // 信頼済みcheckout・明示commitの既存生成器のみを使用する。
  const {buildClassic}=await import(pathToFileURL(join(checkout,"tools/build-classic.mjs")).href);
  const classic=await buildClassic();
  assert.equal(typeof classic,"string");
  assert.ok(classic.length>0,"生成物が空");
  const next=source.slice(0,a)+classic+source.slice(b);
  assert.equal(extractClassic(next),classic,"生成範囲の衝突");
  if(updating){
    module.rubyflamSource={repository:lock.repository,commit,files,
      classic:{gitBlob:gitBlob(classic),byteLength:Buffer.byteLength(classic)}};
    module.gitBlob=gitBlob(next);
    module.byteLength=Buffer.byteLength(next);
  }else{
    assert.equal(gitBlob(classic),lock.classic.gitBlob,"生成物が受入済み固定blobと異なる");
    assert.equal(gitBlob(next),module.gitBlob,"合成runtimeが固定manifestと異なる");
    assert.equal(Buffer.byteLength(next),module.byteLength);
  }
  // 生成中に別編集が入っていないか確認し、候補だけを書き出す。
  // 2ファイル更新はGit上の一つの差分。中断時は旧commitから復元する。
  assert.equal(await readFile(path,"utf8"),original,"合成runtimeが生成中に変更された");
  assert.equal(await readFile(manifestPath,"utf8"),manifestText,"manifestが生成中に変更された");
  if(next!==original) await writeFile(path,next,"utf8");
  if(updating) await writeFile(manifestPath,JSON.stringify(m,null,2)+"\n","utf8");
  await verifyEmbedded();
  console.log(updating?"Rubyflam更新候補生成成功（CI/Reviewは別）":"Rubyflam固定生成物の再現・照合成功");
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [checkout,flag,commit,...rest]=process.argv.slice(2);
  assert.ok(checkout&&rest.length===0&&
    (flag===undefined||(flag==="--update"&&commit)),"固定checkout [--update <full SHA>]");
  await sync(resolve(checkout),commit);
}
