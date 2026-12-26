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
    <label>Photo of your page<input id="photo" type="file" accept="image/*"></label>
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
    byId('count').textContent=n>1000?'Highlight a shorter section or trim to 1,000 characters.':n+' / 1,000 characters'
    button.disabled=!n||n>1000||field.disabled
  }
  for(const event of ['input','select','keyup','pointerup'])field.addEventListener(event,count)
  const controller=new AbortController()
  dialog.addEventListener('close',()=>controller.abort(),{once:true})
  const photo=byId('photo')
  photo.onchange=async()=>{
    const file=photo.files[0]
    if(!file)return
    const status=byId('scanState')
    status.textContent='Reading your page…'
    photo.disabled=field.disabled=source.disabled=true
    count()
    try{
      const image=await snapshot(file)
      const response=await fetch('/api/tutor',{method:'POST',signal:controller.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'scan',image,source:source.value})})
      const result=await response.json()
      if(!response.ok)throw Error(result.error)
      field.value=result.text
      status.textContent='Check the scan. Highlight a passage to study just that part.'
    }catch{
      status.textContent='Couldn’t read the page. Try a clearer photo or paste text below.'
    }finally{
      photo.value=''
      photo.disabled=field.disabled=source.disabled=false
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
