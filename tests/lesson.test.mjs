import test from 'node:test'
import assert from 'node:assert/strict'
import {advanceLesson,lessonContext,clipsFor} from '../public/lesson.mjs'

test('a follow-up after fourteen messages retains the initial goal, example and open question',()=>{
  let state=advanceLesson({},{
    topic:'Air pressure',speech:'What changes on a mountain?',
    thread:{anchor:'Cooking rice in Ladakh',difficulty:'Temperature and pressure',takeaway:'Boiling varies with pressure'}
  },'Help me understand cooking in Ladakh')
  for(let i=0;i<12;i++){
    state=advanceLesson(state,{speech:'What about altitude?',thread:{takeaway:'Step '+i}},'Go on')
  }
  assert.equal(state.goal,'Help me understand cooking in Ladakh')
  assert.equal(state.covered.length,6)
  assert.equal(state.anchor,'Cooking rice in Ladakh')
  assert.equal(state.difficulty,'Temperature and pressure')
  assert.equal(state.waitingFor,'What about altitude?')
  const next=advanceLesson(state,{speech:'Gravity keeps a satellite in orbit.',topic:'Gravity',thread:{switched:true}},'What is gravity?')
  assert.equal(next.goal,'What is gravity?')
  assert.equal(next.difficulty,'')
  assert.equal(next.anchor,'')
  assert.equal(next.waitingFor,'')
})

test('select relevant practice concepts only and respect learning preferences',()=>{
  const history=Array.from({length:20},(_,i)=>({content:'Turn '+i}))
  const cards=[{concept:'Poetry',due:12},{concept:'Pressure',due:11,comparison:{attempts:['private']}}]
  const ctx=lessonContext(history,{concept:'Pressure'},cards,true,30)
  assert.equal(ctx.history.length,14)
  assert.equal(ctx.cards.length,1)
  assert.equal(ctx.cards[0].concept,'Pressure')
  assert.ok(!('comparison' in ctx.cards[0]))
  assert.equal(lessonContext(history,{concept:'Pressure'},cards,false).cards.length,0)
})

test('long explanations play in order without dropped words or broken Unicode',()=>{
  for(const s of ['Now picture the same cooker on a hill. '.repeat(39).trim(),'तापमान बढ़ेगा। दबाव भी बढ़ेगा। '.repeat(40).trim(),'🍎'.repeat(1060)]){
    const clips=clipsFor(s)
    assert.ok(clips.length>=3)
    assert.ok(clips.every(c=>c && Array.from(c).length<=480))
    assert.equal(clips.join('').replaceAll(' ',''),s.replaceAll(' ',''))
    assert.ok(clips.every(c=>!/[\uD800-\uDBFF]$/.test(c)))
  }
})
