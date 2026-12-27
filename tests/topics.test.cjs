const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const src=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8')
const deck=src.slice(src.indexOf('const offlineTopics'),src.indexOf('let page=0'))
const storage=new Map()

function openDeck(fetch){
  return vm.runInNewContext(deck+'\nnextTopics();({nextTopics,prepareTopics,get cards(){return activeTopics},get ready(){return generation}})',{
    fetch,document:{hidden:false,body:{classList:{contains:()=>false}},addEventListener(){}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
  })
}

test('shuffle avoids the last 24 titles, even after a reload offline',()=>{
  const recent=[]
  let deck=openDeck(async()=>({ok:false}))
  for(let i=0;i<50;i++){
    if(i===20)deck=openDeck(async()=>({ok:false}))
    else if(i)deck.nextTopics()
    assert.equal(new Set([...recent,...deck.cards]).size,recent.length+4)
    recent.push(...deck.cards)
    if(recent.length>24)recent.splice(0,4)
  }
})
test('generated questions are used on shuffle and saved for the next visit',async()=>{
  const questions=Array.from({length:8},(_,i)=>'Question about discovery '+i+'?')
  const deck=openDeck(async()=>({ok:true,json:async()=>({questions})}))
  assert.equal(deck.ready,undefined)
  deck.prepareTopics()
  await deck.ready
  deck.nextTopics()
  assert.ok(deck.cards.every(q=>questions.includes(q)))
  const reload=openDeck(async()=>({ok:false}))
  assert.equal(new Set([...deck.cards,...reload.cards]).size,8)
  assert.ok(reload.cards.every(q=>questions.includes(q)))
})
