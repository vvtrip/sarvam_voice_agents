import {t} from './i18n.mjs?v=4'

const storageKey='ripple-notes-v1'
const byId=id=>document.getElementById(id)
const read=()=>JSON.parse(localStorage.getItem(storageKey)||'[]')

export function newNote(language){
  return {id:crypto.randomUUID(),language}
}

function store(note){
  const notes=read().filter(item=>item.id!==note.id)
  if(note.text)notes.unshift(note)
  localStorage.setItem(storageKey,JSON.stringify(notes))
}

export function listNotes(panel,modal){
  const notes=read()
  if(!notes.length)return
  const section=document.createElement('section')
  const heading=document.createElement('h3')
  heading.textContent=t('My notes')
  section.append(heading)
  for(const note of notes){
    const button=document.createElement('button')
    button.className='note-entry'
    button.lang=note.language
    button.textContent=note.text
    button.onclick=()=>editNote(note,modal)
    section.append(button)
  }
  panel.prepend(section)
}

// A draft belongs to one finished lesson. Only an explicit Save writes it to storage.
export function editNote({id,language},modal){
  // My learning can edit or delete a note while its transcript is still open.
  const note=read().find(item=>item.id===id)||{id,language,text:''}
  modal('My note',`<small>Write what you learned or record up to 30 seconds. Transcribe sends audio to Sarvam Dictate. Notes are saved only on this device.</small>
    <label>My own words<textarea id="noteBody" rows="5" maxlength="4000" dir="auto"></textarea></label>
    <small id="noteStatus" role="status"></small>
    <div class="actions"><button id="noteMic"></button><button id="noteSend" hidden>Transcribe</button></div>
    <button id="noteSave" class="primary">Save note</button>
    <button id="noteDelete" hidden>Delete note</button>`)
  const field=byId('noteBody'),mic=byId('noteMic'),send=byId('noteSend')
  const save=byId('noteSave'),remove=byId('noteDelete'),status=byId('noteStatus')
  const dialog=field.closest('dialog')
  const request=new AbortController()
  let recorder,recording,loading=false
  field.value=note.text
  field.lang=note.language
  function refresh(){
    mic.textContent=t(recorder?'Stop recording':recording?'Record again':'Dictate note')
    send.hidden=!recording
    send.disabled=loading
    mic.disabled=loading
    field.readOnly=!!recorder||loading
    save.disabled=!!recorder||loading||!field.value.trim()||field.value.length>4000
    remove.hidden=!note.text||!!recorder||loading
  }
  function release(){
    recorder?.stop()
    recorder=null
    refresh()
  }
  function close(){
    request.abort()
    recording=null
    release()
    window.removeEventListener('pagehide',close)
  }
  dialog.addEventListener('close',close,{once:true})
  window.addEventListener('pagehide',close,{once:true})
  function problem(){
    release()
    status.textContent=t('No speech captured. Check the microphone and try again.')
  }
  mic.onclick=async()=>{
    if(recorder){
      if(recorder.capturing)recorder.finish(937)
      else release()
      return
    }
    recording=null
    const capture=new Conversation()
    recorder=capture
    refresh()
    status.textContent=t('Allow microphone access in Chrome')
    try{
      await capture.start(()=>{},clips=>{
        recording=clips[0]
        release()
        status.textContent=t('Recording ready. Tap Transcribe to send it.')
      },(level,notice,seconds)=>{
        if(notice)return problem()
        status.textContent=t('Recording')+' · 0:'+String(Math.floor(seconds)).padStart(2,'0')+' / 0:30'
        // At 16 kHz the last complete 512-sample block fits at 29.984 s.
        // Stop locally. Only the separate Transcribe button can upload audio.
        if(seconds>=937*512/16000)capture.finish(937)
      },problem)
      if(recorder===capture && dialog.open)capture.record()
      else capture.stop()
    }catch{
      if(recorder===capture)problem()
    }
  }
  send.onclick=async()=>{
    if(loading||!recording||!dialog.open)return
    loading=true
    refresh()
    status.textContent=t('Transcribing')
    try{
      const response=await fetch('/api/tutor',{method:'POST',signal:request.signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({op:'dictate',language:note.language,audio:recording})})
      const result=await response.json()
      if(request.signal.aborted||!dialog.open)return
      if(!response.ok)throw Error()
      recording=null
      if(!result.text){
        status.textContent=t('No speech captured. Check the microphone and try again.')
        return
      }
      field.value=[field.value.trim(),result.text].filter(Boolean).join('\n')
      status.textContent=t('Review your note before saving.')
      field.focus()
    }catch{
      if(!request.signal.aborted)status.textContent=t('Please try again.')
    }finally{
      loading=false
      refresh()
    }
  }
  function commit(text){
    try{
      store({...note,text})
      dialog.close()
    }catch{
      status.textContent=t('Could not save. Check browser storage.')
    }
  }
  field.oninput=refresh
  save.onclick=()=>{if(!save.disabled)commit(field.value.trim())}
  remove.onclick=()=>{if(confirm(t('Delete this note?')))commit('')}
  refresh()
}
