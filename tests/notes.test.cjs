const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const source=readFileSync(require.resolve('../public/notes.mjs'),'utf8')
  .replace(/^import .*/,'').replaceAll('export function','function')

function editor(){
  const dialog={open:true,close(){this.open=false;this.exit()},addEventListener(name,fn){this.exit=fn}}
  const element=()=>({closest:()=>dialog,focus(){},value:''})
  const widgets=new Map()
  const ui=id=>{
    if(!widgets.has(id))widgets.set(id,element())
    return widgets.get(id)
  }
  const sent=[],recorders=[],store=new Map()
  class Conversation{
    async start(begin,complete,level){this.complete=complete;this.level=level;recorders.push(this)}
    record(){this.capturing=true}
    finish(limit){assert.equal(limit,937);this.complete(['sample'])}
    stop(){this.capturing=false;this.closed=true}
  }
  const env={t:s=>s,AbortController,Conversation,confirm:()=>true,
    window:{addEventListener(){},removeEventListener(){}},
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    document:{getElementById:ui},crypto:{randomUUID:()=> 'local-note'},
    fetch:async (path,opts)=>{
      sent.push(JSON.parse(opts.body))
      return {ok:true,json:async()=>({text:'My explanation.'})}
    }}
  const {editNote,newNote,read}=vm.runInNewContext(source+'\n({editNote,newNote,read})',env)
  const note=newNote('hi-IN')
  const open=()=>editNote(note,()=>{dialog.open=true})
  open()
  return {ui,open,sent,dialog,recorders,read}
}

test('Recording stops locally, Transcribe uploads once, and only edits that are saved persist',async()=>{
  const {ui,sent,recorders,read,open}=editor()
  await ui('noteMic').onclick()
  const recorder=recorders[0]
  recorder.level(.1,null,29.984)
  assert.equal(recorder.closed,true)
  assert.equal(sent.length,0)
  const send=ui('noteSend')
  assert.equal(send.hidden,false)
  await Promise.all([send.onclick(),send.onclick()])
  assert.deepEqual(sent,[{op:'dictate',language:'hi-IN',audio:'sample'}])
  assert.equal(ui('noteBody').value,'My explanation.')
  assert.equal(read().length,0)
  ui('noteBody').value='My corrected explanation.'
  ui('noteSave').onclick()
  assert.equal(read()[0].text,'My corrected explanation.')
  assert.ok(!JSON.stringify(read()).includes('sample'))
  open()
  assert.equal(ui('noteBody').value,'My corrected explanation.')
  ui('noteDelete').onclick()
  assert.equal(read().length,0)
  open()
  assert.equal(ui('noteBody').value,'')
})

test('Dismissing a note releases the mic and discards audio without sending it',async()=>{
  const {ui,dialog,sent,recorders,read}=editor()
  await ui('noteMic').onclick()
  dialog.close()
  assert.equal(recorders[0].closed,true)
  assert.equal(sent.length,0)
  assert.equal(read().length,0)
})
