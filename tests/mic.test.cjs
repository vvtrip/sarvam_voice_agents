const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const script=fs.readFileSync(path.join(__dirname,'../public/voice.js'),'utf8')
const Conversation=vm.runInNewContext(script+'\nConversation',{btoa,clearInterval})

function fixture(){
  const input=new Conversation()
  const turns=[],errors=[]
  input.context={sampleRate:16000}
  input.onStart=()=>{}
  input.onTurn=clips=>turns.push(...clips.map(audio=>Buffer.from(audio,'base64')))
  input.onLevel=(level,notice)=>{if(notice)errors.push(notice)}
  input.reset()
  function feed(count,volume){
    for(let i=0;i<count;i++)input.consume(new Float32Array(512).fill(volume),false)
  }
  return {input,turns,errors,feed}
}

test('quiet speech is only sent when explicitly finished',()=>{
  const {input,feed,turns}=fixture()
  input.record()
  feed(12,.008)
  feed(50,0)
  assert.equal(turns.length,0)
  input.finish()
  assert.equal(turns.length,1)
  const wav=turns[0]
  assert.equal(wav.toString('ascii',0,4),'RIFF')
  assert.equal(wav.readUInt32LE(24),16000)
  assert.equal(wav.readUInt16LE(32),2)
  assert.equal(wav.readUInt16LE(34),16)
  assert.equal(wav.readUInt32LE(40),wav.length-44)
  assert.ok(wav.readInt16LE(44)>0)
})

test('manual mode sends soft audio even after a long pause',()=>{
  const {input,feed,turns}=fixture()
  input.record()
  feed(20,.001)
  feed(45,0)
  assert.equal(turns.length,0)
  input.finish()
  assert.equal(turns.length,1)
})

test('digital silence shows a device error without sending a clip',()=>{
  const {input,feed,turns,errors}=fixture()
  input.record()
  feed(10,0)
  input.finish()
  assert.equal(errors.length,1)
  assert.equal(turns.length,0)
})

test('pauses and the former 25-second limit cannot submit a question',()=>{
  const {input,feed}=fixture()
  const turns=[]
  input.onTurn=clips=>turns.push(clips)
  input.record()
  feed(40,.03)
  feed(1000,0)
  feed(150,.02)
  assert.equal(input.capturing,true)
  assert.equal(turns.length,0)
  input.finish()
  input.finish()
  assert.equal(turns.length,1)
  assert.equal(turns[0].length,2)
  for(const clip of turns[0]){
    assert.ok(Buffer.from(clip,'base64').length<800044)
  }
})

test('closing the microphone without sending discards the recording',()=>{
  const {input,feed,turns}=fixture()
  input.record()
  feed(10,.02)
  input.context.close=()=>{}
  input.stop()
  input.finish()
  assert.equal(turns.length,0)
})

test('the meter tracks loud speech then falls during a quiet pause',()=>{
  const {input,feed,turns}=fixture()
  const levels=[]
  input.onLevel=(level,notice,seconds)=>levels.push([level,seconds])
  input.record()
  feed(12,.02)
  feed(80,0)
  assert.ok(levels[0][0]>.01)
  assert.equal(levels.at(-1)[0],0)
  assert.ok(levels.at(-1)[1]>2)
  assert.equal(turns.length,0)
})

