import {t} from './i18n.mjs?v=1'
const byId=id=>document.getElementById(id)

async function snapshot(file){
  const bitmap=await createImageBitmap(file)
  try{
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1850/Math.max(bitmap.width,bitmap.height))
    canvas.width=Math.round(bitmap.width*scale)
    canvas.height=Math.round(bitmap.height*scale)
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    for(const quality of [.87,.68,.5]){
      const image=canvas.toDataURL('image/jpeg',quality).split(',')[1]
      if(image.length<2650000)return image
    }
    throw Error('Crop the photo around a paragraph and retry.')
  }finally{bitmap.close()}
}

export function studyPage({modal,languages,language,start}){
  modal('Learn from a page',`
    <p>Choose one page without personal details. Sarvam reads the photo. Check the text before using it.</p>
    <label>Page language<select id="source"></select></label>
    <label>Photo of your page<input id="photo" type="file" hidden accept="image/*"><button id="choosePhoto" type="button">Select a photo</button></label>
    <p id="scanState" role="status">Or paste a passage below.</p>
    <label>Lesson passage<textarea id="excerpt" rows="6" placeholder="Paste a paragraph, or select part of the scanned text…"></textarea></label>
    <small id="count"></small>
    <button id="usePage" disabled>Use this passage</button>`)
  const dialog=byId('panel').closest('dialog')
  const source=byId('source'), field=byId('excerpt'), button=byId('usePage')
  for(const [code,name] of Object.entries(languages))source.add(new Option(name,code))
  source.value=language
  function selected(){
    return (field.value.substring(field.selectionStart,field.selectionEnd)||field.value).trim()
  }
  function count(){
    const n=selected().length
    byId('count').textContent=n>1000?t('Highlight a shorter section or trim to 1,000 characters.'):n+' / 1,000'
    button.disabled=!n||n>1000||field.disabled
  }
  for(const event of ['input','select','keyup','pointerup'])field.addEventListener(event,count)
  const controller=new AbortController()
  dialog.addEventListener('close',()=>controller.abort(),{once:true})
  const photo=byId('photo')
  byId('choosePhoto').onclick=()=>photo.click()
  photo.onchange=async()=>{
    const file=photo.files[0]
    if(!file)return
    const status=byId('scanState')
    status.textContent=t('Reading your page…')
    byId('choosePhoto').disabled=photo.disabled=field.disabled=source.disabled=true
    count()
    try{
      const image=await snapshot(file)
      const response=await fetch('/api/tutor',{method:'POST',signal:controller.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'scan',image,source:source.value})})
      const result=await response.json()
      if(!response.ok)throw Error(result.error)
      field.value=result.text
      status.textContent=t('Check the scan. Highlight a passage to study just that part.')
    }catch{
      status.textContent=t('Couldn’t read the page. Try a clearer photo or paste text below.')
    }finally{
      photo.value=''
      byId('choosePhoto').disabled=photo.disabled=field.disabled=source.disabled=false
      if(!controller.signal.aborted)count()
    }
  }
  button.onclick=()=>{
    const passage=selected()
    if(!passage||passage.length>1000)return
    dialog.close()
    start(passage,source.value)
  }
}

// Only retain translations in memory for the open passage, including pending requests.
export function translationsForLesson(request){
  const cache=new Map()
  return function translate(passage,source,target){
    const key=JSON.stringify([source,target,passage.trim()])
    if(!cache.has(key)){
      const pending=request(passage.trim(),source,target).catch(error=>{
        cache.delete(key)
        throw error
      })
      if(cache.size>=64)cache.delete(cache.keys().next().value)
      cache.set(key,pending)
    }
    return cache.get(key)
  }
}

let lookup,passageRequest
function createLookup(){
  passageRequest=new AbortController()
  const signal=passageRequest.signal
  return translationsForLesson(async (passage,source,target)=>{
    const response=await fetch('/api/tutor',{method:'POST',signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'translate',passage,source,target})})
    const result=await response.json()
    if(!response.ok || !result.text)throw Error()
    return result.text
  })
}

export function clearPassage(){
  passageRequest?.abort()
  lookup=undefined
  byId('sourceNote').hidden=true
  byId('sourceNote').open=false
  byId('original').replaceChildren()
  byId('translated').textContent=''
  byId('translate').onclick=null
  byId('target').onchange=null
}

export function showPassage(text,source,languages,language){
  const note=byId('sourceNote'), original=byId('original'), output=byId('translated')
  const target=byId('target'), action=byId('translate')
  lookup ||= createLookup()
  const current=lookup
  let selection=0
  original.replaceChildren()
  target.replaceChildren()
  for(const [code,label] of Object.entries(languages)){
    if(source!==code && (code==='en-IN'||source==='en-IN'))target.add(new Option(label,code))
  }
  if(source==='en-IN')target.value=language==='en-IN'?'hi-IN':language
  note.hidden=false
  note.open=true
  note.querySelector('summary').textContent=t('Lesson passage')+' · '+languages[source]
  original.lang=source
  function clear(){
    selection++
    output.hidden=true
    output.textContent=''
    original.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
    action.textContent=t('Translate all')
  }
  clear()
  async function translate(sentence){
    clear()
    const turn=selection
    sentence?.setAttribute('aria-pressed','true')
    action.textContent=sentence?t('Translate all'):t('Translate again')
    output.hidden=false
    output.lang=target.value
    output.textContent=t('Translating…')
    try{
      const result=await current(sentence?.textContent||text,source,target.value)
      if(current===lookup && turn===selection)output.textContent=result
    }catch{
      if(current===lookup && turn===selection)output.textContent=t('Translation unavailable. Try again.')
    }
  }
  const segments=new Intl.Segmenter(source.replace("od-IN","or-IN"),{granularity:'sentence'}).segment(text)
  for(const {segment} of segments){
    const sentence=document.createElement('button')
    sentence.type='button'
    sentence.textContent=segment
    sentence.setAttribute('aria-pressed','false')
    sentence.onclick=()=>translate(sentence)
    original.append(sentence)
  }
  target.onchange=clear
  action.onclick=()=>translate()
}
