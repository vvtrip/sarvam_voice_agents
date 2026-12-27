const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const path=require('node:path')

function lesson(remember){
  const src=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8')
  const part=src.slice(src.indexOf('let challenge=null'),src.indexOf('async function ask('))
  const widgets={}
  const saved={remember,cards:[]}
  const env={saved,t:value=>value,localise(){},ui:key=>widgets[key]??={},input:{},idle(){},cancel(){},latest:'Ready',
    voice:null,history:[],persist(){},document:{createElement:()=>({append(){}})}}
  const run=vm.runInNewContext(part+
    '\n({start:()=>ui("beginChallenge").onclick(),updateChallenge,remember,get state(){return challenge},compare:()=>{}})',
    env)
  vm.runInNewContext('compareAttempts=()=>{}',env)
  return {run,saved}
}

test('teach back keeps both attempts even if the teacher omits a memory',()=>{
  const {run,saved}=lesson(true)
  run.updateChallenge({topic:'Pressure'},'What is pressure?',null)
  run.start()
  run.updateChallenge({speech:'A hint'},'Steam gets trapped.','first')
  assert.equal(saved.cards.length,0)
  run.updateChallenge({speech:'You linked pressure to temperature.'},'Higher pressure raises the boiling point.','second')
  assert.deepEqual(Array.from(saved.cards[0].comparison.attempts),['Steam gets trapped.','Higher pressure raises the boiling point.'])
  assert.ok(saved.cards[0].due<=Date.now()+86400000)
})

test('turning off memory allows an in-session comparison without a stored copy',()=>{
  const {run,saved}=lesson(false)
  run.updateChallenge({topic:'Pressure'},'How does it work?',null)
  run.start()
  run.updateChallenge({speech:'A hint'},'First attempt','first')
  run.updateChallenge({speech:'Another example'},'Second attempt','second')
  assert.equal(run.state.attempts.length,2)
  assert.equal(saved.cards.length,0)
})
