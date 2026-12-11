import assert from "node:assert/strict";
import test from "node:test";
import {execFileSync,spawnSync} from "node:child_process";
import {mkdtemp,mkdir,writeFile,readFile,copyFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {gitBlob} from "../tools/sync-rubyflam.mjs";

const names=["src/index.js","src/output.js","LICENSE","tools/build-classic.mjs","package.json"];
const begin="    // BEGIN RUBYFLAM GENERATED CLASSIC\n";
const end="    // END RUBYFLAM GENERATED CLASSIC\n";
const before="外側の既存処理\n"+begin,after=end+"既存の後続処理\n";
const makePayload=label=>"// MIT fixture\n"+label+"\n";

test("固定更新CLIはGit入力から生成物とmanifestを更新し、異常時は変更しない",async()=>{
  const temp=await mkdtemp(join(tmpdir(),"rubyflam-sync-"));
  try{
    const jo=join(temp,"JO"),up=join(temp,"Rubyflam");
    for(const path of [join(jo,"runtime"),join(jo,"tools"),join(up,"src"),join(up,"tools")]) await mkdir(path,{recursive:true});
    await copyFile(new URL("../tools/sync-rubyflam.mjs",import.meta.url),join(jo,"tools/sync-rubyflam.mjs"));
    const git=(...args)=>execFileSync("git",["-C",up,...args],{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
    git("init","-q");git("config","user.name","Fixture");git("config","user.email","fixture@example.invalid");git("config","core.autocrlf","false");git("config","commit.gpgsign","false");
    await writeFile(join(up,"package.json"),'{"type":"module","name":"rubyflam"}\n');
    await writeFile(join(up,"LICENSE"),"MIT fixture\n");
    await writeFile(join(up,"src/output.js"),"// fixture\n");
    await writeFile(join(up,"tools/build-classic.mjs"),'import {readFile} from "node:fs/promises";\nexport async function buildClassic(){return "// MIT fixture\\n"+(await readFile(new URL("../src/index.js",import.meta.url),"utf8"));}\n');
    await writeFile(join(up,"src/index.js"),"old\n");
    git("add",".");git("commit","-qm","old");
    const old=git("rev-parse","HEAD");
    const files=Object.fromEntries(names.map(n=>[n,git("rev-parse",old+":"+n)]));
    const payload=makePayload("old"),source=before+payload+after;
    const path=join(jo,"runtime/transform-shared.js"),manifestPath=join(jo,"runtime/manifest.json");
    const other={id:"transform-engine",path:"runtime/transform-engine.js",gitBlob:"a".repeat(40),byteLength:123};
    const manifest={schemaVersion:1,semanticsVersion:"1",modules:[{
      id:"transform-shared",path:"runtime/transform-shared.js",gitBlob:gitBlob(source),byteLength:Buffer.byteLength(source),
      rubyflamSource:{repository:"kinoko34077/rubyflam",commit:old,files,classic:{gitBlob:gitBlob(payload),byteLength:Buffer.byteLength(payload)}}
    },other]};
    await writeFile(path,source);await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n");
    const cli=(...args)=>spawnSync(process.execPath,[join(jo,"tools/sync-rubyflam.mjs"),up,...args],{encoding:"utf8"});
    const ok=(r)=>assert.equal(r.status,0,r.stderr);
    const snapshot=async()=>[await readFile(path,"utf8"),await readFile(manifestPath,"utf8")];
    const unchanged=async(expected)=>assert.deepEqual(await snapshot(),expected);
    const reject=async(expected,...args)=>{
      const r=cli(...args);assert.notEqual(r.status,0,r.stdout);await unchanged(expected);
    };
    const initial=await snapshot();
    ok(cli());await unchanged(initial);
    // 既存固定版の生成範囲だけが破損した場合は旧再現経路で復旧。
    await writeFile(path,before+"broken\n"+after);ok(cli());await unchanged(initial);
    await writeFile(join(up,"src/index.js"),"new\n");
    git("add",".");git("commit","-qm","new");
    const next=git("rev-parse","HEAD");
    await reject(initial);
    await reject(initial,"--update","main");
    await reject(initial,"--update","0".repeat(40));
    await writeFile(join(up,"src/output.js"),"// dirty\n");
    await reject(initial,"--update",next);
    git("checkout","--","src/output.js");
    await writeFile(path,source+"dirty outer\n");
    const dirty=await snapshot();await reject(dirty,"--update",next);
    await writeFile(path,source);
    ok(cli("--update",next));
    const updated=JSON.parse(await readFile(manifestPath,"utf8"));
    const entry=updated.modules[0],newPayload=makePayload("new"),newSource=before+newPayload+after;
    assert.equal(await readFile(path,"utf8"),newSource);
    assert.equal(entry.rubyflamSource.commit,next);
    assert.deepEqual(entry.rubyflamSource.files,Object.fromEntries(names.map(n=>[n,git("rev-parse",next+":"+n)])));
    assert.deepEqual(entry.rubyflamSource.classic,{gitBlob:gitBlob(newPayload),byteLength:Buffer.byteLength(newPayload)});
    assert.equal(entry.gitBlob,gitBlob(newSource));assert.equal(entry.byteLength,Buffer.byteLength(newSource));
    assert.deepEqual(updated.modules[1],other);
    const accepted=await snapshot();ok(cli());await unchanged(accepted);
    ok(cli("--update",next));await unchanged(accepted);
    // 生成器が埋込境界と衝突する新版は書込み前に拒否。
    await writeFile(join(up,"src/index.js"),begin);
    git("add",".");git("commit","-qm","bad marker");
    await reject(accepted,"--update",git("rev-parse","HEAD"));
  }finally{await rm(temp,{recursive:true,force:true});}
});
