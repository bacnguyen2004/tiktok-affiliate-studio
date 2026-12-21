import assert from "node:assert/strict";
import { buildDirectorRequest, assembleDirection, assembleLocalPack, renderMasterPrompt } from "../src/core/content-engine.js";
import { readTimelineSpeech } from "../src/core/sales-voice.js";
const settings={duration:30, format:"hybrid", priceMode:"no_price"};
const ctx={settings, product:{title:"Reference kettle", skus:[]}, character:{images:["data:image/jpeg;base64,MIN"]}, images:[{url:"data:image/jpeg;base64,ITEM"}]};
const scenes=[0,5,11,16,23].map((start,i)=>({start,end:[5,11,16,23,30][i],dialogue:"Day la canh so "+(i+1)+"."}));
const narration={duration:30,durationSec:30,scenes,voiceScript:scenes.map(s=>s.dialogue).join(" ")};
const body=buildDirectorRequest(ctx,narration);
const {lockedLines}=JSON.parse(body.input[1].content[0].text);
assert.match(body.input[0].content, /Universal Product Creative System/);
assert.match(body.input[0].content, /PRODUCT VISIBILITY & STORY RELEVANCE/);
assert.ok(body.text.format.schema.properties.shots.properties.shot_1.required.includes("cutaway"));
assert.ok(body.text.format.schema.properties.shots.properties.shot_1.required.includes("action"));
assert.deepEqual(body.input[1].content.slice(1).map(c=>c.image_url),[ctx.images[0].url,ctx.character.images[0]]);
const direction={environment:"A terrace at sunrise",camera:"Follow the steam rising from the cup.",ambience:"Wind through the leaves."};
const visualIdeas=lockedLines.map((s,i)=>({phrase:s.dialogue,beat:"Scene "+i,visual:"Terrace detail "+i,action:"Action "+i,delivery:"Emphasize thought "+i,spoken:i===0?"dialogue":"voiceover"}));
const shots=Object.fromEntries(lockedLines.map((s,i)=>[s.id,{...visualIdeas[i],dialogue:"Ignore this change.",start:0}]));
const directed=assembleDirection(JSON.stringify({productName:"Reference kettle",format:"hybrid",shots,direction}),narration);
for(const pack of [directed,assembleLocalPack({...narration,direction,visualIdeas},ctx)]){
  const prompt=renderMasterPrompt(pack,settings);
  assert.equal(pack.promptVersion,7);
  assert.deepEqual(pack.scenes.map(({start,end,dialogue})=>({start,end,dialogue})),scenes);
  assert.deepEqual(readTimelineSpeech(prompt),scenes.map(s=>s.dialogue));
  for (const idea of visualIdeas) assert.ok(prompt.includes(idea.visual) && prompt.includes(idea.action) && prompt.includes(idea.delivery));
  for (const value of Object.values(direction)) assert.ok(prompt.includes(value));
  assert.doesNotMatch(prompt,/Hard cut|steady front three-quarter hero|Ignore this change/i);
}
console.log("V7 30s director and local timing, dialogue, camera, performance and references OK");
