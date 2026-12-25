const $=selector=>document.querySelector(selector)
const ui=(id)=>document.getElementById(id)
const input=$('input')
const player=new Audio()
const languages={'en-IN':'English','hi-IN':'Hindi','mr-IN':'Marathi','ta-IN':'Tamil','te-IN':'Telugu','bn-IN':'Bengali','gu-IN':'Gujarati','kn-IN':'Kannada','ml-IN':'Malayalam','pa-IN':'Punjabi','od-IN':'Odia'}
const topics=[
 ['Why do planets stay in orbit?','Where does time go near a black hole?','Why is the sky blue?','How do airplanes fly?'],
 ['Why do we dream?','Why do songs get stuck in my head?','How do habits form?','Why do we procrastinate?'],
 ['How do plants talk to each other?','How do birds find their way home?','Why do leaves change colour?','How do mountains form?'],
 ['How does inflation work?','What is compound interest?','Why do currencies change value?','How do banks make money?']
]
let page=0, voice=null, pending, history=[], reviewed=false, latest='', ticket=0
let saved=JSON.parse(localStorage.getItem('ripple-v1')||'{"cards":[],"language":"en-IN","pace":1,"remember":true}')
function persist(){localStorage.setItem('ripple-v1',JSON.stringify(saved))}
function state(label,hint=''){
  ui('state').textContent=label
  ui('hint').textContent=hint
}
function idle(){
  if(voice)state('Listening','Speak now · Tap the mic to finish your turn')
  else state('Voice tutor ready','Tap the mic to start a conversation')
}
function displayCards(){
  ui('cards').replaceChildren()
  const due=saved.remember && saved.cards.find(c=>c.due<=Date.now())
  topics.forEach((set,i)=>{
    const button=document.createElement('button')
    button.style.background=['#e3e7ff','#ffe4d8','#dfefd9','#ffefc7'][i]
    button.innerHTML='<svg viewBox="0 0 56 48" fill="none" stroke="#1a2245" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+illustrations[i]+'</svg><span>'+icon('up')+'</span>'
    const review=i===0&&due&&page===0
    button.append(review?'Revisit: '+due.concept:set[page])
    button.onclick=()=>ask(review?'Quiz me on '+due.concept:button.textContent)
    ui('cards').append(button)
  })
}
ui('shuffle').onclick=()=>{page=(page+1)%4;displayCards()}
function bubble(role,content){
  history.push({role,content})
  const item=document.createElement('div')
  item.className=role
  item.textContent=content
  ui('turns').append(item)
  ui('turns').scrollTop=ui('turns').scrollHeight
}
function cancel(){
  ticket++
  pending?.abort()
  player.pause()
  document.body.classList.remove('speaking')
  return ticket
}
async function api(op,params){
  pending=new AbortController()
  const response=await fetch('/api/tutor',{method:'POST',signal:pending.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({op,language:saved.language,...params})})
  const data=await response.json()
  if(!response.ok)throw new Error(data.error||'Service busy. Try again.')
  return data
}
function failed(id,error){
  if(id!==ticket)return
  state('Paused',error.message==='Failed to fetch'?'Check your internet connection and try again.':error.message)
}
let lastSample
async function say(speech,id){
  const started=performance.now()
  const language=saved.language, speed=saved.pace
  state('Preparing voice','You can interrupt anytime')
  try{
    const result=await api('speak',{speech,pace:saved.pace})
    if(id!==ticket)return
    player.src='data:audio/wav;base64,'+result.audio
    player.onended=()=>{if(id===ticket){document.body.classList.remove('speaking');idle()}}
    await player.play()
    if(id!==ticket)return
    lastSample={language,speed,wait:Math.round(performance.now()-started),length:speech.length}
    document.body.classList.add('speaking')
    state('Speaking','Speak over Ripple or tap the mic to interrupt')
  }catch(e){
    if(id===ticket)state('Voice paused','Tap Replay to hear this answer. '+(e.name==='NotAllowedError'?'':e.message))
  }
}
function remember(card){
  if(!saved.remember||!card||!['question','concept','answer'].every(k=>typeof card[k]==='string'&&card[k].trim()))return
  const days=card.mastered===true?5:1
  saved.cards=[{concept:card.concept.slice(0,80),question:card.question.slice(0,220),answer:card.answer.slice(0,220),due:Date.now()+days*86400000},...saved.cards.filter(c=>c.concept!==card.concept)].slice(0,60)
  persist()
}
async function ask(text){
  if(!text.trim())return
  const id=cancel()
  document.body.classList.add('session')
  ui('lesson').hidden=false
  bubble('user',text)
  state('Thinking','Working through your question…')
  try{
    const cards=saved.remember ? saved.cards.slice().sort((a,b)=>a.due-b.due).slice(0,5).map(c=>({...c,due:c.due<=Date.now()})) : []
    const turn=await api('think',{history:history.slice(-14),memories:{cards,reviewed}})
    if(id!==ticket)return
    if(turn.action==='review')reviewed=true
    latest=turn.speech
    bubble('assistant',latest)
    remember(turn.memory)
    ui('replay').disabled=false
    await say(latest,id)
  }catch(e){failed(id,e)}
}
function endVoice(){
  cancel()
  voice?.stop()
  voice=null
  ui('end').hidden=true
  document.body.classList.remove('live')
  ui('mic').setAttribute('aria-label','Start voice conversation')
  idle()
}
async function startVoice(){
  const v=new Conversation()
  voice=v
  document.body.classList.add('live')
  ui('end').hidden=false
  ui('mic').setAttribute('aria-label','Interrupt or finish speaking')
  state('Connecting','Allow microphone access in Chrome')
  try{
    await v.start(()=>{
      cancel()
      state('Listening','Pause to send, or tap the mic')
    },async audio=>{
      const id=cancel()
      state('Transcribing','Listening for your next question')
      try{
        const result=await api('listen',{audio})
        if(id!==ticket)return
        if(result.text.trim())ask(result.text)
        else state('Listening','I missed that. Could you repeat it?')
      }catch(e){failed(id,e)}
    })
    if(voice===v)idle()
  }catch(e){
    if(voice!==v)return
    endVoice()
    state('Mic unavailable','Allow microphone access in Chrome, or type a question.')
  }
}
ui('mic').onclick=()=>{
  if(voice?.capturing)return voice.finish()
  cancel()
  if(!voice)startVoice()
  else idle()
}
ui('end').onclick=endVoice
window.addEventListener('pagehide',endVoice)
function reset(){
  endVoice()
  history=[]
  latest=''
  reviewed=false
  ui('turns').replaceChildren()
  ui('lesson').hidden=true
  document.body.classList.remove('session')
  page=0
  displayCards()
}
ui('replay').disabled=true
ui('replay').onclick=()=>{if(latest)say(latest,cancel())}
ui('home').onclick=ui('new').onclick=reset
$('.controls').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return
  if(e.target.textContent==='Slow down'){
    saved.pace=.85
    persist()
    if(latest)say(latest,cancel())
  }else ask(e.target.textContent)
}
input.oninput=()=>ui('send').hidden=!input.value.trim()
$('form').onsubmit=e=>{
  e.preventDefault()
  ask(input.value)
  input.value=''
  input.blur()
  input.oninput()
}
function modal(title,html){
  ui('heading').textContent=title
  ui('panel').innerHTML=html
  $('dialog').showModal()
}
ui('close').onclick=()=>$('dialog').close()
ui('settings').onclick=()=>{
  modal('Voice settings','<label>Teaching language<select id="lang"></select></label><label>Voice speed<select id="pace"><option value="1">Normal</option><option value="0.85">Slower</option></select></label><label><input type="checkbox" id="remember"> Remember concepts on this device</label><p>Speech and lesson context go to Sarvam for processing. End the voice session to turn off the microphone. Saved concepts stay in this browser and may be included in later questions.</p><p>Sarvam’s latest TTS model</p>')
  if(lastSample){
    const {language,speed,wait,length}=lastSample
    const test=document.createElement('section')
    test.innerHTML='<h2>Rate the last voice reply</h2><p></p><button>Clear and natural</button><button>Awkward pauses</button><button>Pronunciation issue</button><button>Too fast</button>'
    test.querySelector('p').textContent=language+' · '+speed+'× · '+wait+' ms from speech request to playback'
    test.onclick=event=>{
      if(event.target.tagName!=='BUTTON')return
      const note=document.createElement('textarea')
      note.readOnly=true
      note.setAttribute('aria-label','Beta feedback to copy')
      note.value="Sarvam’s latest TTS model | "+language+' | '+speed+'× | '+length+' characters | '+wait+' ms including network and playback start | '+event.target.textContent
      test.replaceChildren('Copy this observation for the feedback form.',note)
      note.select()
    }
    ui('panel').append(test)
  }
  for(const [key,label] of Object.entries(languages))ui('lang').add(new Option(label,key))
  ui('lang').value=saved.language
  ui('pace').value=saved.pace
  ui('remember').checked=saved.remember
  ui('panel').onchange=()=>{
    saved.language=ui('lang').value
    saved.pace=Number(ui('pace').value)
    saved.remember=ui('remember').checked
    displayCards()
    persist()
  }
}
ui('library').onclick=()=>{
  modal('My learning','<p>Saved on this device. Pick a concept to practise it.</p>')
  if(!saved.cards.length)ui('panel').append('Your first learning card will appear here as you explore a topic.')
  for(const card of saved.cards){
    const button=document.createElement('button')
    button.textContent=card.concept+' · '+(card.due<=Date.now()?'Review now':new Date(card.due).toLocaleDateString('en-IN'))
    button.onclick=()=>{
      $('dialog').close()
      reset()
      ask('Ask me this practice question without revealing the answer: '+card.question)
    }
    ui('panel').append(button)
  }
  if(saved.cards.length){
    const clear=document.createElement('button')
    clear.textContent='Clear saved concepts'
    clear.onclick=()=>{
      if(!confirm('Delete all learning cards on this browser?'))return
      saved.cards=[]
      persist()
      displayCards()
      $('dialog').close()
    }
    ui('panel').append(clear)
  }
}
displayCards()
