const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const script=fs.readFileSync(path.join(__dirname,'../public/voice.js'),'utf8')
const Conversation=vm.runInNewContext(script+'\nConversation',{btoa})

function fixture(){
  const input=new Conversation()
  const turns=[],errors=[]
  input.context={sampleRate:16000}
  input.onStart=()=>{}
  input.onTurn=audio=>turns.push(Buffer.from(audio,'base64'))
  input.onLevel=(level,notice)=>{if(notice)errors.push(notice)}
  input.reset()
  function feed(count,volume){
    for(let i=0;i<count;i++)input.consume(new Float32Array(512).fill(volume),false)
  }
  return {input,turns,errors,feed}
}

test('quiet speech followed by a pause produces exactly one WAV',()=>{
  const {feed,turns}=fixture()
  feed(12,.008)
  feed(50,0)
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
