const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const source=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8')
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8')
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)))

function mockLesson(){
  const elements=new Map()
  let stopped=0
  const ui=id=>{
    if(!elements.has(id))elements.set(id,{focus(){},replaceChildren(){},querySelector(){return null}})
    return elements.get(id)
  }
  const heardReplies=new Map()
  const ratings=[]
  const env={ui,$:ui,heardReplies,latestReply:null,finished:false,
    document:{body:{classList:{toggle(){},remove(){}}}},
    input:{oninput(){}},endVoice(){stopped++},idle(){},clearPassage(){},displayCards(){},t:x=>x,
    attachRating:(reply,clip)=>ratings.push([reply,clip.receipt])}
  vm.runInNewContext(section('function setFinished(', "ui('exampleLesson').onclick"),env)
  return {env,ui,heardReplies,ratings,get stopped(){return stopped}}
}

test('Feedback appears only after Finish lesson and stays paired with its own reply',()=>{
  assert.doesNotMatch(html,/id="feedback"/)
  const lesson=mockLesson()
  const {env,ui,heardReplies,ratings}=lesson
  ui('finish').onclick()
  assert.equal(env.finished,false)
  const first={},second={}
  env.latestReply=second
  heardReplies.set(first,{receipt:'first'})
  heardReplies.set(second,{receipt:'second'})
  assert.equal(ratings.length,0)
  ui('finish').onclick()
  ui('finish').onclick()
  assert.equal(lesson.stopped,1)
  assert.deepEqual(ratings,[[first,'first'],[second,'second']])
  assert.equal(ui('.controls').hidden,true)
  assert.equal(ui('teachBack').hidden,true)
  assert.equal(ui('new').hidden,false)
  assert.equal(ui('lessonNote').hidden,false)
  assert.equal(ui('lesson').hidden,undefined)
  env.reset()
  assert.equal(heardReplies.size,0)
  assert.equal(env.latestReply,undefined)
  assert.equal(env.finished,false)
  assert.equal(ui('new').hidden,true)
  assert.equal(ui('lessonNote').hidden,true)
  assert.equal(ui('.controls').hidden,false)
})

test('Opening a rating sends nothing. Save submits just the selected clip once.',async()=>{
  const sent=[]
  const node=()=>({children:[],append(...children){this.children.push(...children)},setAttribute(){},
    classList:{add(){}},querySelector(){return {focus(){}}},add(){},remove(){}})
  let details
  const env={languages:{'en-IN':'English'},document:{createElement:node},Option:class {},
    t:x=>x,localise(){},fetch:async(url,options)=>{
      sent.push(JSON.parse(options.body))
      return {ok:true,json:async()=>({saved:true})}
    }}
  const attach=vm.runInNewContext(section('function attachRating(', "ui('library').onclick")+'\nattachRating',env)
  attach({after(el){details=el}},{language:'en-IN',speed:1,wait:250,receipt:'specific-turn'})
  const [select,save]=details.children
  assert.equal(save.disabled,true)
  select.value='Too fast'
  select.onchange()
  assert.equal(sent.length,0)
  await Promise.all([save.onclick(),save.onclick()])
  assert.deepEqual(sent,[{op:'feedback',receipt:'specific-turn',rating:'Too fast',speed:1,wait_ms:250}])
})
