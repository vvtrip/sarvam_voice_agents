const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const script=fs.readFileSync(require.resolve('../public/theme.js'),'utf8')

function open(storage,dark){
  const root={dataset:{}},meta={}
  const control=()=>({setAttribute(name,value){this[name]=value}})
  const header=control()
  header.cloneNode=()=>({...control(),removeAttribute(){}})
  const toggles=[]
  const system={matches:dark,addEventListener(_,fn){this.change=fn}}
  const document={documentElement:root,querySelector:()=>meta,querySelectorAll:()=>toggles,
    getElementById:id=>id==='theme'?header:{before:btn=>toggles.push(btn)},
    addEventListener(_,fn){this.ready=fn}}
  vm.runInNewContext(script,{document,matchMedia:()=>system,localStorage:storage})
  const initial=root.dataset.theme
  toggles.push(header)
  document.ready()
  return {root,meta,system,initial,toggles}
}

test('both buttons follow the OS until a choice and persist it before paint',()=>{
  const storage=new Map()
  const device={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
  const {system,toggles,root,initial}=open(device,false)
  assert.equal(initial,'light')
  system.matches=true
  system.change()
  assert.equal(root.dataset.theme,'dark')
  toggles[1].onclick()
  assert.ok(toggles.every(btn=>btn['aria-pressed']==='false'))
  assert.equal(open(device,true).initial,'light')
  toggles[0].onclick()
  const restored=open(device,false)
  assert.equal(restored.initial,'dark')
  assert.ok(restored.toggles.every(btn=>btn['aria-pressed']==='true'))
})
test('the theme can still change when local storage is unavailable',()=>{
  const blocked=()=>{throw Error('storage blocked')}
  const {root,toggles}=open({getItem:blocked,setItem:blocked},true)
  toggles[0].onclick()
  assert.equal(root.dataset.theme,'light')
})
