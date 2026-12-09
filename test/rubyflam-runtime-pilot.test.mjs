import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {verifyEmbedded} from "../tools/sync-rubyflam.mjs";

const load=(source,globals={})=>{
  const sandbox={...globals};
  sandbox.globalThis=sandbox;
  vm.runInNewContext(source,sandbox);
  return sandbox;
};
const plain=value=>JSON.parse(JSON.stringify(value));
test("Rubyflam生成物の固定とJO公開契約",async()=>{
  const {source,payload,module}=await verifyEmbedded();
  const classic=load(payload).Rubyflam;
  const browser=load(source);
  const cjs=load(source,{module:{exports:{}}});
  const shared=browser.TransformShared;
  assert.equal(browser.Rubyflam,undefined,"JO内部の生成物はglobalへ漏らさない");
  assert.equal(cjs.TransformShared,cjs.module.exports);
  for(const method of ["inspectRubyPairLimits","normalizeNarouRubyText","parseRubySegments","parseRenderableRubySegments","hasRubySegments"]){
    assert.equal(typeof shared[method],"function");
  }
  const examples=["漢字《かんじ》","｜山田太郎《やまだたろう》","漢字(かんじ)","かな交じり《かなまじり》","｜青歯《Bluetooth》","漢字《がんじ》","｜前\n漢字《かんじ》","｜漢字《かんじ》学校《がっこう》","字[[じ]]","｜A&B《x》"];
  for(const s of examples)for(const opts of [{},{maxBaseLength:3,maxRubyLength:4},{allowLooseNarouImplicitBase:true,allowLoosePageImplicitBase:true}])for(const markers of [undefined,{open:"(",close:")"},{open:"[[",close:"]]"}]){
    const expected=plain(classic.parseRenderableRubySegments(s,markers,opts));
    assert.deepEqual(plain(shared.parseRenderableRubySegments(s,markers,opts)),expected);
    assert.deepEqual(plain(cjs.module.exports.parseRenderableRubySegments(s,markers,opts)),expected);
  }
  assert.deepEqual(plain(shared.parseRubySegments("😀𠮷野《よしの》")),[{type:"text",text:"😀"},{type:"ruby",text:"𠮷野《よしの》",base:"𠮷野",ruby:"よしの"}]);
  assert.equal(shared.resolveEffectiveRubySettings({url_overrides:{"https://example.com":{open:"(",close:")"}}},{max_base_length:24},"https://example.com","example.com").source,"url");
  assert.ok(source.includes("const parseRubySegments = rubyflam.parseRubySegments;"));
  assert.ok(!source.includes("const isRubyReadingCharacter"));
  assert.ok(module.rubyflamSource.classic.byteLength>0);
});
