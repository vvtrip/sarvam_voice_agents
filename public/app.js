import {newNote,editNote,listNotes} from './notes.mjs?v=2'
import {advanceLesson,lessonContext,clipsFor} from './lesson.mjs'

import {studyPage,showPassage,clearPassage} from './study.mjs?v=7'

const $=selector=>document.querySelector(selector)
const ui=(id)=>document.getElementById(id)
const input=$('input')
const player=new Audio()
import {t,localise,loadLabels,useLabels} from './i18n.mjs?v=4'
// Keep a shuffled offline deck so a slow network never blocks Shuffle.
const offlineTopics=[
  'How do airplanes stay up?','Why does popcorn pop?','Why does metal feel colder than wood?',
  'Why do we dream?','Why do songs get stuck in our heads?','How do optical illusions work?',
  'How do plants share warnings?','How do birds find their way home?','Can a tree survive lightning?',
  'Why does money lose value?','Who decided how long a second is?','How do QR codes survive scratches?',
  'Why do onions make us cry?','How did people make ice before fridges?','How can a cricket ball swing?',
  'Who invented zero?','How do dolphins recognise each other?','Why does a train whistle change pitch?',
  'How do architects cool a courtyard?','How do historians read lost scripts?','Why does a dosa turn crisp?',
  'Why do we have fingerprints?','Can a volcano change the weather?','Why do mirrors seem to swap sides?',
  'How does a camera focus?','Why do we get goosebumps?','How do bees give directions?',
  'How does an auction work?','Can a star become a diamond?','How do blind people read maps?',
  'What makes a joke funny?','How do roots crack concrete?','Why do bridges have gaps?',
  'How do actors remember lines?','How do passports get their colours?','Why does a bicycle balance?'
]
function randomOrder(values){
  const copy=values.slice()
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    const temp=copy[i]
    copy[i]=copy[j]
    copy[j]=temp
  }
  return copy
}
let saved=JSON.parse(localStorage.getItem('ripple-v1')||'{"cards":[],"language":"en-IN","pace":1,"remember":true}')
if(Object.hasOwn(saved,'shareQuestion')){
  delete saved.shareQuestion
  localStorage.setItem('ripple-v1',JSON.stringify(saved))
}
const topicCache='ripple-questions-v2'
let recentTopics=JSON.parse(localStorage.getItem(topicCache)||'[]')
const queueKey='ripple-next-topics'
const queued=JSON.parse(localStorage.getItem(queueKey)||'{}')
let available=queued.language===saved.language && Array.isArray(queued.questions) ? queued.questions : []
let activeTopics=[], localDeck=[], generation
function saveQueue(){
  localStorage.setItem(queueKey,JSON.stringify({language:saved.language,questions:available}))
}
const keyFor=q=>q.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu,'')
function prepareTopics(){
  if(generation || available.length>=4 || document.hidden || document.body.classList.contains('session'))return
  const language=saved.language
  generation=fetch('/api/tutor',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op:'topics',language,recent:recentTopics.slice(-20)})
  }).then(async response=>{
    if(!response.ok)return
    const {questions}=await response.json()
    if(language===saved.language && Array.isArray(questions)){
      const fresh=questions.filter(q=>typeof q==='string' && q.trim().length>=8 && q.length<=105)
      available.push(...randomOrder(fresh))
      saveQueue()
    }
  }).catch(()=>{}).finally(()=>{
    generation=null
  })
}
function nextTopics(){
  const blocked=new Set(recentTopics.map(keyFor))
  const next=[]
  while(next.length<4){
    if(!available.length && !localDeck.length){
      const deck=saved.language==='en-IN'?offlineTopics:offlineTopics.map(q=>t(q))
      localDeck=randomOrder(deck)
    }
    const question=available.pop() || localDeck.pop()
    const key=keyFor(question)
    if(!key || blocked.has(key))continue
    blocked.add(key)
    next.push(question)
  }
  saveQueue()
  activeTopics=next
  recentTopics=[...recentTopics,...next].slice(-24)
  localStorage.setItem(topicCache,JSON.stringify(recentTopics))
}
let page=0, voice=null, pending, history=[], reviewed=false, latest='', ticket=0

const {cast,personalities,samples,welcome}=await fetch('/voices.json?v=4').then(response=>response.json())
const languages=Object.fromEntries(Object.entries(welcome).map(([key,entry])=>[key,entry.name]))
if(!Object.hasOwn(languages,saved.language))saved.language='en-IN'
const studioVoice='studio'
const studioName='Vaibhav'
let studioAvailable=false
fetch('/api/tutor').then(response=>response.json()).then(config=>{
  studioAvailable=config.studio===true
  if(ui('speaker') && draft)showVoices()
  else updateCast()
}).catch(()=>{})
saved.voices ||= {}
saved.persona ||= 'storyteller'
saved.tone ||= 'auto'
const speeds=[0.5,0.75,0.85,1,1.1,1.25,1.5,1.75,2]
const sample=new Audio()
let previewRequest
let draft
function currentVoice(preferences=saved){
  const options=cast[preferences.language] || cast['en-IN']
  const preferred=preferences.voices[preferences.language]
  if(preferred===studioVoice && studioAvailable)return preferred
  if(preferred && options.includes(preferred))return preferred
  return preferences.language==='en-IN' ? options[1] : options[0]
}
function setRate(audio,rate=saved.pace){
  audio.preservesPitch=true
  audio.defaultPlaybackRate=rate
  audio.playbackRate=rate
}
function changeSpeed(rate){
  saved.pace=rate
  setRate(player)
  setRate(sample)
  ui('speed').textContent=rate+'×'
  if(ui('pace'))ui('pace').value=rate
  persist()
}
function delivery(preferences=saved){
  if(preferences.tone!=='auto')return preferences.tone
  return ['storyteller','host'].includes(preferences.persona)?'happy':'natural'
}
function stopSample(){
  previewRequest?.abort()
  previewRequest=null
  sample.pause()
  if(ui('preview'))ui('preview').textContent='▶ '+t('Preview voice')
}
async function previewVoice(){
  if(previewRequest)return stopSample()
  if(!player.paused)cancel()
  const request=new AbortController()
  previewRequest=request
  ui('preview').textContent=t('Stop preview')
  ui('message').textContent=t('Preparing a sample…')
  try{
    const response=await fetch('/api/tutor',{method:'POST',signal:request.signal,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op:'speak',preview:true,speech:samples[draft.language],language:draft.language,speaker:currentVoice(draft),tone:delivery(draft)})})
    const result=await response.json()
    if(request!==previewRequest)return
    if(!result.audio)throw new Error(t('Try another voice.'))
    sample.src='data:audio/wav;base64,'+result.audio
    setRate(sample,draft.pace)
    await sample.play()
    ui('message').textContent=''
  }catch(error){
    if(request!==previewRequest)return
    stopSample()
    ui('message').textContent=t('Try another voice.')
  }
}
sample.onended=stopSample
$('dialog').addEventListener('close',stopSample)
function updateCast(){
  const id=currentVoice()
  ui('cast').textContent=id===studioVoice?studioName:id.split('_')[0].replace(/^./,c=>c.toUpperCase())
}
function showVoices(){
  ui('speaker').replaceChildren()
  if(studioAvailable)ui('speaker').add(new Option(studioName+' · '+t('Content Studio clone'),studioVoice))
  for(const id of cast[draft.language] || cast['en-IN']){
    const [name,lang,...parts]=id.split('_')
    const description=parts.join(' ')
    const suffix=t(description)
    const label=name[0].toUpperCase()+name.slice(1)+(saved.language==='en-IN'||suffix!==description?' · '+suffix:'')
    ui('speaker').add(new Option(label,id))
  }
  ui('speaker').value=currentVoice(draft)
  ui('tone').closest('label').hidden=currentVoice(draft)===studioVoice
  ui('styleDetail').textContent=t(personalities[draft.persona].detail)
}
function setupVoice(){
  for(const [id,style] of Object.entries(personalities))ui('persona').add(new Option(t(style.name),id))
  for(const speed of speeds)ui('pace').add(new Option(speed+'×',speed))
  ui('persona').value=draft.persona
  ui('tone').value=draft.tone
  ui('preview').textContent='▶ '+t('Preview voice')
  ui('preview').onclick=previewVoice
  showVoices()
}
ui('cast').onclick=()=>ui('settings').click()
ui('speed').onclick=()=>changeSpeed(speeds[(speeds.indexOf(saved.pace)+1)%speeds.length])
changeSpeed(saved.pace)
updateCast()

function persist(){localStorage.setItem('ripple-v1',JSON.stringify(saved))}
function state(label,hint=''){
  ui('state').parentElement.classList.toggle('ready',label==='Voice tutor ready')
  ui('state').textContent=t(label)
  ui('hint').textContent=t(hint)
}
function idle(){
  if(finished)return state('Lesson complete')
  if(voice)state('Recording','Tap End & send to submit your question')
  else state('Voice tutor ready',document.body.classList.contains('session')?'Tap the mic or type a follow-up':'')
}
function displayCards(){
  ui('cards').replaceChildren()
  const due=saved.remember && saved.cards.find(c=>(c.language||'en-IN')===saved.language && c.due<=Date.now())
  if(!activeTopics.length)nextTopics()
  activeTopics.forEach((question,i)=>{
    const button=document.createElement('button')
    button.innerHTML='<svg viewBox="0 0 56 48" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+illustrations[i]+'</svg><span>'+icon('up')+'</span>'
    const review=i===0&&due&&page===0
    button.append(review?t('Revisit')+' · '+due.concept:question)
    button.lang=review?'':saved.language
    button.onclick=()=>ask(review?t('Quiz me')+' · '+due.concept:button.textContent)
    ui('cards').append(button)
  })
}
ui('shuffle').onclick=()=>{
  page++
  nextTopics()
  displayCards()
  prepareTopics()
}
function bubble(role,content){
  history.push({role,content})
  const item=document.createElement('div')
  item.className=role
  item.textContent=content
  ui('turns').append(item)
  ui('turns').scrollTop=ui('turns').scrollHeight
  return item
}
function cancel(){
  if(document.body.classList.contains('speaking') && lessonThread.turns){
    lessonThread.interrupted=true
  }
  ui('beginChallenge').disabled=false
  ticket++
  pending?.abort()
  player.onended=null
  player.pause()
  stopSample()
  document.body.classList.remove('speaking')
  return ticket
}
// Each spoken question spans independent serverless requests.
let lessonThread={}
let passage=''
ui('study').onclick=()=>studyPage({modal,languages,language:saved.language,start(text,source){
  passage=text
  showPassage(text,source,languages,saved.language)
  ask(t('Explain the main idea of the selected passage in simple words with one example.'))
}})
const depthSelect=ui('depth')
depthSelect.value=saved.depth||'auto'
depthSelect.onchange=()=>{
  saved.depth=depthSelect.value
  persist()
}
let openingQuestion=""
function startTrace(){
  return {id:crypto.randomUUID(),start:Date.now(),first:true,opening:openingQuestion}
}
async function api(op,params){
  pending=new AbortController()
  const response=await fetch('/api/tutor',{method:'POST',signal:pending.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({op,language:saved.language,persona:saved.persona,...params})})
  const data=await response.json()
  if(!response.ok)throw new Error(saved.language==='en-IN' && data.error?data.error:t('Please try again.'))
  return data
}
function failed(id,error){
  if(id!==ticket)return
  state('Paused',error.message==='Failed to fetch'?'Check your internet connection and try again.':error.message)
}
// Keep each receipt paired with the reply that actually started playing.
const heardReplies=new Map()
let latestReply
let finished=false
let timings={}
let latestSignature
async function say(speech,id,language=saved.language,speaker=currentVoice(),trace=startTrace()){
  const reply=latestReply
  const started=performance.now()
  const tone=speaker===studioVoice?'natural':delivery()
  const signature=latestSignature
  // The last clip closes the root trace. Include the entire signed reply there,
  // even with preset voices. The studio speaker needs proof on all clips.
  function proof(last){
    return last||speaker===studioVoice ? {lesson:speech,signature} : {}
  }
  state('Preparing voice','Tap the mic to interrupt')
  try{
    const [opening,...rest]=clipsFor(speech)
    const result=await api('speak',{speech:opening,language,speaker,tone,...proof(!rest.length),trace:{...trace,last:!rest.length}})
    if(id!==ticket)return
    async function playClip(clip,final){
      if(id!==ticket)return
      player.src='data:audio/wav;base64,'+clip.audio
      player.onended=final
      setRate(player)
      await player.play()
    }
    function done(){
      if(id!==ticket)return
      lessonThread.interrupted=false
      document.body.classList.remove('speaking')
      idle()
    }
    // Limit lookahead to one clip and honour interruption between clips.
    function prepare(index){
      if(index>=rest.length || id!==ticket)return null
      return api('speak',{speech:rest[index],language,speaker,tone,...proof(index===rest.length-1),
        trace:{...trace,first:false,last:index===rest.length-1}}).catch(()=>null)
    }
    let tail
    async function resumeAt(index){
      if(id!==ticket)return
      const next=await tail
      if(id!==ticket)return
      if(!next){
        done()
        lessonThread.interrupted=true
        state('Voice paused','Tap Replay to hear the full reply.')
        return
      }
      const more=index+1<rest.length
      tail=more?prepare(index+1):null
      try{
        await playClip(next,more?()=>resumeAt(index+1):done)
      }catch{done()}
    }
    const playing=playClip(result,rest.length?()=>resumeAt(0):done)
    tail=prepare(0)
    await playing
    if(id!==ticket)return
    if(reply)heardReplies.set(reply,{
      receipt:result.receipt,language,speed:saved.pace,wait:Math.max(1,Math.round(performance.now()-started))
    })
    document.body.classList.add('speaking')
    state('Speaking','Tap the mic to interrupt and start recording')
  }catch(e){
    if(id===ticket)state('Voice paused','Tap Replay to hear this answer.')
  }
}
// Keep both learner attempts tied to the question they answered, even if
// the tutor changes the topic label between turns.
let challenge=null
function showChallenge(){
  const bar=ui('teachBack')
  bar.hidden=false
  const stage=challenge?.attempts.length ?? -1
  ui('challengeLabel').textContent=stage<0?'Teach it back':stage===0?'First try':stage===1?'Try again':'Your two attempts'
  ui('challengeHelp').textContent=stage<0?'Explain the idea in your own words.':
    stage===0?'Tell Ripple how it works. Speak or type below.':
    stage===1?'Use the hint to explain it one more time.':'Compare the two explanations you gave.'
  ui('beginChallenge').textContent=stage<0?'Start':stage===2?'Compare':'Exit'
  localise(bar,true)
}
function showChecks(area,checks){
  const table=document.createElement('table')
  table.className='ideas'
  table.innerHTML='<caption>Ideas in your explanation</caption><thead><tr><th>Idea</th><th>First</th><th>Second</th></tr></thead>'
  localise(table)
  for(const check of checks){
    const row=table.insertRow()
    row.insertCell().textContent=check.idea
    for(const label of check.labels){
      const cell=row.insertCell()
      cell.textContent=t(label[0].toUpperCase()+label.slice(1))
      cell.className=label
    }
  }
  area.prepend(table)
}
function comparison(item,parent=ui('panel')){
  const area=document.createElement('section')
  area.className='comparison'
  for(const [i,label] of ['First try','Second try'].entries()){
    const heading=document.createElement('h3')
    heading.textContent=t(label)
    const body=document.createElement('p')
    body.textContent=item.attempts[i]
    area.append(heading,body)
  }
  const next=document.createElement('p')
  next.textContent=item.feedback
  area.append(next)
  parent.append(area)
  if(item.checks)showChecks(area,item.checks)
  return area
}
function compareAttempts(){
  modal('Teach it back','')
  const item=challenge
  const area=comparison(item)
  if(item.checks||!item.reference)return
  const status=document.createElement('small')
  status.setAttribute('role','status')
  area.prepend(status)
  async function check(){
    status.textContent=t('Checking the same two ideas in both attempts…')
    try{
      const response=await fetch('/api/tutor',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({op:'assess',attempts:item.attempts,reference:item.reference,language:item.language})})
      if(!response.ok)throw Error()
      const {checks}=await response.json()
      item.checks=checks
      status.remove()
      showChecks(area,checks)
      const card=saved.cards.find(c=>c.concept===item.topic)
      if(saved.remember && card?.comparison===item.record){
        card.comparison.checks=checks
        persist()
      }
    }catch{
      status.textContent=t('Idea check unavailable. You can still compare both attempts below.')
    }
  }
  check()
}
ui('beginChallenge').onclick=()=>{
  if(challenge?.attempts.length===2)return compareAttempts()
  if(challenge){
    challenge=null
    input.placeholder=t('Ask by voice or type here…')
    showChallenge()
    return
  }
  if(!latest||voice)return
  cancel()
  idle()
  challenge={reference:latest,language:saved.language,topic:latestConcept||history.find(turn=>turn.role==='user')?.content.slice(0,80)||'Lesson',attempts:[]}
  showChallenge()
  input.placeholder=t('Explain it in your own words…')
}
let latestConcept=''
function updateChallenge(turn,text,stage){
  const concept=turn.memory?.concept||turn.topic
  if(typeof concept==='string')latestConcept=concept.slice(0,80)
  if(stage && challenge){
    challenge.attempts.push(text.trim().slice(0,900))
    if(stage==='second'){
      challenge.feedback=turn.speech
      if(saved.remember&&!saved.cards.some(c=>c.concept===challenge.topic)){
        remember({concept:challenge.topic,question:'Explain '+challenge.topic+' with another example.',answer:turn.speech})
      }
      const card=saved.cards.find(c=>c.concept===challenge.topic)
      if(saved.remember && card){
        card.comparison=challenge.record={attempts:[...challenge.attempts],feedback:challenge.feedback}
        persist()
      }
      compareAttempts()
    }
  }else if(challenge?.attempts.length===2)challenge=null
  input.placeholder=t(challenge?.attempts.length===1?'Explain it again with the hint…':'Ask by voice or type here…')
  showChallenge()
}
function remember(card){
  if(!saved.remember||!card||!['question','concept','answer'].every(k=>typeof card[k]==='string'&&card[k].trim()))return
  const days=card.mastered===true?5:1
  const comparison=saved.cards.find(c=>c.concept===card.concept)?.comparison
  saved.cards=[{language:saved.language,comparison,concept:card.concept.slice(0,80),question:card.question.slice(0,220),answer:card.answer.slice(0,220),due:Date.now()+days*86400000},...saved.cards.filter(c=>c.concept!==card.concept)].slice(0,60)
  persist()
}
async function ask(text,asrMs=0,trace=startTrace()){
  if(voice || finished)return
  if(!text.trim())return
  const id=cancel()
  openingQuestion ||= text.trim().slice(0,600)
  trace.opening=openingQuestion
  const language=saved.language, speaker=currentVoice()
  const thoughtStart=performance.now()
  timings={asrMs}
  document.body.classList.add('session')
  ui('lesson').hidden=false
  bubble('user',text)
  state('Thinking','Working through your question…')
  try{
    const {history:recent,cards}=lessonContext(history,lessonThread,saved.cards,saved.remember)
    const stage=challenge && challenge.attempts.length<2 ? (challenge.attempts.length?'second':'first') : null
    ui('beginChallenge').disabled=true
    const turn=await api('think',{passage,teachBack:stage,trace:{...trace,last:false},language,speaker,depth:depthSelect.value,thread:lessonThread,history:recent,memories:{cards,reviewed}})
    if(id!==ticket)return
    lessonThread=advanceLesson(lessonThread,turn,text)
    if(turn.action==='review')reviewed=true
    timings.thinkMs=Math.round(performance.now()-thoughtStart)
    latest=turn.speech
    latestSignature=turn.signature
    latestReply=bubble('assistant',latest)
    ui('finish').disabled=false
    if(stage && challenge.topic && turn.memory){
      turn.memory.concept=challenge.topic
      // A hinted answer is progress. Check independent recall tomorrow.
      turn.memory.mastered=false
    }
    remember(turn.memory)
    updateChallenge(turn,text,stage)
    ui("beginChallenge").disabled=false
    ui('replay').disabled=false
    await say(latest,id,language,speaker,{...trace,first:false})
  }catch(e){failed(id,e)}
  finally{if(id===ticket)ui("beginChallenge").disabled=false}
}
function endVoice(){
  cancel()
  voice?.stop()
  voice=null
  ui('levels').hidden=true
  ui('mic').disabled=false
  document.body.classList.remove('live','recording')
  ui('mic').setAttribute('aria-label',t('Record a question'))
  idle()
}

function inputProblem(message){
  endVoice()
  state('Mic unavailable',message)
}

const wave=ui('waveform')
const pen=wave.getContext('2d')
const amplitudes=new Float32Array(70)
function showLevel(level,notice,seconds=0){
  if(notice){
    if(voice && !voice.capturing)endVoice()
    state('Check mic',notice)
    return
  }
  const elapsed=Math.floor(seconds)
  ui('elapsed').textContent=Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0')
  amplitudes.copyWithin(0,1)
  amplitudes[amplitudes.length-1]=Math.min(1,Math.sqrt(level*12))
  pen.clearRect(0,0,wave.width,wave.height)
  pen.fillStyle='#464fdf'
  amplitudes.forEach((amount,i)=>{
    const height=Math.max(4,amount*80)
    pen.fillRect(i*8,(wave.height-height)/2,5,height)
  })
}

async function submitRecording(clips){
  endVoice()
  const id=cancel()
  const started=performance.now()
  ui('mic').disabled=true
  try{
    const transcript=[]
    const trace=startTrace()
    for(const [i,audio] of clips.entries()){
      state('Transcribing',clips.length===1?'Reading your question…':t('Transcribing')+' '+(i+1)+' / '+clips.length)
      const result=await api('listen',{audio,trace:{...trace,first:i===0,last:false}})
      if(id!==ticket)return
      if(result.text?.trim())transcript.push(result.text.trim())
    }
    if(transcript.length && challenge && challenge.attempts.length<2){
      modal('Check what Ripple heard','<label>Your explanation<textarea id="correct" rows="5"></textarea></label><button id="submitTry">Send explanation</button>')
      const field=ui('correct')
      field.value=transcript.join(' ')
      idle()
      ui('submitTry').onclick=()=>{
        if(!field.value.trim())return
        $('dialog').close()
        ask(field.value,Math.round(performance.now()-started),{...trace,first:false})
      }
    }else if(transcript.length)ask(transcript.join(' '),Math.round(performance.now()-started),{...trace,first:false})
    else state('No words recognised','Tap the microphone and try again.')
  }catch(error){
    if(id===ticket)state('Transcription failed',error.message)
  }finally{
    if(!voice)ui('mic').disabled=false
  }
}

async function startVoice(){
  const v=new Conversation()
  voice=v
  ui('mic').disabled=true
  state('Connecting','Allow microphone access in Chrome')
  try{
    await v.start(()=>{
      document.body.classList.add('live','recording')
      amplitudes.fill(0)
      showLevel(0)
      ui('levels').hidden=false
      ui('mic').disabled=false
      ui('mic').setAttribute('aria-label',t('End and send recording'))
      state('Recording','Pause as long as you need. Tap End & send when finished.')
    },submitRecording,showLevel,inputProblem)
    if(voice===v)v.record()
  }catch(e){
    if(voice!==v)return
    const errors={
      NotAllowedError:'Allow microphone access in Chrome’s site settings, then tap the mic.',
      NotFoundError:'No microphone found. Connect one and try again.',
      NotReadableError:'Chrome cannot open your microphone. Close other recording apps and try again.'
    }
    inputProblem(errors[e.name]||'Could not start audio capture. Reload Chrome or type a question.')
  }
}
ui('mic').onclick=()=>{
  if(finished)return
  if(voice?.capturing)return voice.finish()
  if(!voice){
    cancel()
    startVoice()
  }
}
ui('end').onclick=()=>voice?.finish()
window.addEventListener('pagehide',endVoice)
let lessonNote
ui('lessonNote').onclick=()=>{
  if(!finished)return
  lessonNote ||= newNote(saved.language)
  editNote(lessonNote,modal)
}
function setFinished(value){
  finished=value
  document.body.classList.toggle('finished',value)
  ui('finish').hidden=value
  ui('new').hidden=!value
  ui('lessonNote').hidden=!value
  if(!value)lessonNote=undefined
  ui('depth').hidden=value
  ui('replay').hidden=value
  $('.controls').hidden=value
  $('.dock').hidden=value
}

ui('finish').onclick=()=>{
  if(finished||!latestReply)return
  endVoice()
  setFinished(true)
  idle()
  ui('teachBack').hidden=true
  for(const [reply,clip] of heardReplies)attachRating(reply,clip)
  const lastRating=ui('turns').querySelector('.turn-feedback:last-child summary')
  const focusTarget=lastRating||ui('new')
  focusTarget.focus({preventScroll:true})
  ui('turns').scrollTop=ui('turns').scrollHeight
}

function reset(){
  endVoice()
  setFinished(false)
  ui('finish').disabled=true
  ui('replay').disabled=true
  latestReply=undefined
  heardReplies.clear()
  input.value=''
  input.oninput()
  passage=''
  clearPassage()
  history=[]
  lessonThread={}
  openingQuestion=""
  latest=''
  latestSignature=undefined
  challenge=null
  latestConcept=''
  ui('teachBack').hidden=true
  ui('beginChallenge').disabled=false
  input.placeholder=t('Ask by voice or type here…')
  reviewed=false
  ui('turns').replaceChildren()
  ui('lesson').hidden=true
  document.body.classList.remove('session')
  idle()
  page=0
  displayCards()
}
ui('exampleLesson').onclick=()=>ask(t('Why does food cook faster in a pressure cooker?'))
ui('finish').disabled=true
ui('replay').disabled=true
ui('replay').onclick=()=>{if(latest)say(latest,cancel())}
ui('home').onclick=ui('new').onclick=reset
$('.controls').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return
  if(!e.target.id)ask(e.target.textContent)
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
  ui('heading').textContent=t(title)
  ui('panel').removeAttribute('aria-busy')
  ui('panel').innerHTML=html
  localise(ui('panel'))
  ui('panel').onchange=null
  if(!$('dialog').open)$('dialog').showModal()
}
ui('close').onclick=()=>$('dialog').close()
ui('settings').onclick=()=>{
  draft={...saved,voices:{...saved.voices}}
  modal('Voice settings',`<div class="voice-grid">
<label>Language<select id="lang"></select></label>
<label>Speed<select id="pace"></select></label>
</div>
<label>Speaker<select id="speaker"></select></label>
<label>Teaching style<select id="persona"></select></label>
<small id="styleDetail"></small>
<label>Expression<select id="tone"><option value="auto">Match teaching style</option><option value="natural">Natural</option><option value="happy">Cheerful</option><option value="whisper">Whisper</option><option value="confused">Puzzled</option></select></label>
<button id="preview">▶ Preview voice</button>
<small id="message" role="status"></small>
<label><input type="checkbox" id="remember"> Remember concepts on this device</label>
<div class="actions"><button id="discard">Cancel</button><button class="primary" id="saveVoice">Save changes</button></div>`)
  setupVoice()
  for(const [key,label] of Object.entries(languages))ui('lang').add(new Option(label,key))
  ui('lang').value=draft.language
  ui('pace').value=draft.pace
  ui('remember').checked=draft.remember
  ui('panel').onchange=event=>{
    stopSample()
    if(event.target.id==='speaker')draft.voices[draft.language]=ui('speaker').value
    draft.language=ui('lang').value
    draft.persona=ui('persona').value
    draft.tone=ui('tone').value
    draft.pace=Number(ui('pace').value)
    draft.remember=ui('remember').checked
    ui('message').textContent=''
    showVoices()
  }
  ui('discard').onclick=()=>$('dialog').close()
  ui('saveVoice').onclick=()=>{
    const switched=saved.language!==draft.language
    if(switched){
      if(voice || document.body.classList.contains('session'))endVoice()
      selectLanguage(draft.language,draft)
    }else{
      commitPreferences(draft)
      $('dialog').close()
      updateCast()
      displayCards()
    }
  }
}
ui('privacy').onclick=()=>modal('Voice & privacy',`<p>AI speech from Sarvam’s latest TTS model. Lesson context and audio go to Sarvam for processing. End &amp; send turns off the microphone before uploading your recording. Your attempts stay on this device. Future reviews can include the practice question and its answer.</p>`)
function attachRating(reply,clip){
  const {language,speed,wait}=clip
  const rating=document.createElement('details')
  rating.className='turn-feedback'
  rating.innerHTML='<summary>Feedback</summary><small>Save your rating privately with Ripple’s creator. The creator may share ratings, voice settings, request ID and timing with Sarvam in a batch. No audio or lesson text is included.</small><p></p>'
  localise(rating)
  rating.querySelector('p').textContent=languages[language]+' · '+speed+'×'
  const message=document.createElement('small')
  message.setAttribute('role','status')
  const summary=rating.querySelector('summary')
  if(!clip.receipt){
    message.textContent=t('Feedback unavailable for this clip.')
  }else{
    const select=document.createElement('select')
    select.setAttribute('aria-label',t('Rate the opening voice clip'))
    select.add(new Option(t('Rate the opening clip…'),''))
    for(const label of ['Clear and natural','Awkward pauses','Pronunciation issue','Too fast']){
      select.add(new Option(t(label),label))
    }
    const save=document.createElement('button')
    save.disabled=true
    save.textContent=t('Save feedback')
    select.onchange=()=>{
      save.disabled=!select.value
    }
    save.onclick=async()=>{
      if(save.disabled||!select.value)return
      save.disabled=select.disabled=true
      message.textContent=t('Saving…')
      try{
        const response=await fetch('/api/tutor',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({op:'feedback',receipt:clip.receipt,rating:select.value,speed,wait_ms:wait})})
        if(!response.ok || !(await response.json()).saved)throw Error('Save failed')
        summary.textContent=t('Thanks! Saved for the next batch.')
        rating.classList.add('saved')
        select.remove()
        save.remove()
        message.remove()
        rating.open=false
        summary.focus({preventScroll:true})
      }catch{
        save.disabled=select.disabled=false
        message.textContent=t('Could not save. Try again or rate a new reply.')
      }
    }
    rating.append(select,save)
  }
  rating.append(message)
  reply.after(rating)
}
ui('library').onclick=()=>{
  modal('My learning','<p>Saved on this device. Pick a concept to practise it.</p>')
  listNotes(ui('panel'),modal)
  if(!saved.cards.length && !ui('panel').querySelector('.note-entry'))ui('panel').append(t('Your first learning card will appear here as you explore a topic.'))
  for(const card of saved.cards){
    const button=document.createElement('button')
    button.textContent=card.concept+' · '+(card.due<=Date.now()?t('Review now'):new Date(card.due).toLocaleDateString(saved.language))
    button.onclick=()=>{
      $('dialog').close()
      reset()
      ask(t('Quiz me')+' · '+card.concept)
    }
    ui('panel').append(button)
    if(card.comparison?.attempts?.length===2){
      const details=document.createElement('details')
      const caption=document.createElement('summary')
      caption.textContent=t('See both attempts')
      details.append(caption)
      ui('panel').append(details)
      comparison(card.comparison,details)
    }
  }
  if(saved.cards.length){
    const clear=document.createElement('button')
    clear.textContent=t('Clear saved concepts')
    clear.onclick=()=>{
      if(!confirm(t('Delete all learning cards on this browser?')))return
      saved.cards=[]
      persist()
      displayCards()
      $('dialog').close()
    }
    ui('panel').append(clear)
  }
}
const dialog=$('dialog')
let introRequest
const narration=new Audio()
function silenceIntro(){
  introRequest?.abort()
  introRequest=undefined
  narration.pause()
  narration.onended=null
  dialog.classList.remove('narrating')
  if(ui('listenIntro'))ui('listenIntro').textContent=welcome[saved.language].replay
}
dialog.addEventListener('close',()=>{
  if(dialog.open)return
  choosing++
  silenceIntro()
  dialog.classList.remove('welcome')
  dialog.scrollTop=0
  draft=undefined
  if(!activeTopics.length && !document.body.classList.contains('session'))displayCards()
})
window.addEventListener('pagehide',silenceIntro)

function chooseLanguage(){
  if(voice || document.body.classList.contains('session'))endVoice()
  silenceIntro()
  dialog.classList.add('welcome')
  modal(welcome[saved.language].choose,'<div class="choices"></div>')
  const choices=ui('panel').querySelector('.choices')
  for(const [code,copy] of Object.entries(welcome)){
    const button=document.createElement('button')
    button.lang=code
    button.textContent=copy.name
    button.setAttribute('aria-pressed',String(saved.language===code))
    button.onclick=()=>selectLanguage(code)
    choices.append(button)
  }
  dialog.scrollTop=0
  choices.querySelector('[aria-pressed=true]').focus({preventScroll:true})
}

let choosing=0
function commitPreferences({voices,persona,tone,pace,remember}){
  Object.assign(saved,{voices,persona,tone,remember})
  changeSpeed(pace)
}

async function selectLanguage(code,preferences=null){
  silenceIntro()
  const attempt=++choosing
  ui('panel').setAttribute('aria-busy','true')
  const previous=saved.language
  let labels
  try{labels=await loadLabels(code)}
  catch{
    if(attempt===choosing && dialog.open){
      chooseLanguage()
      ui('panel').append(t('Check your internet connection and try again.'))
    }
    return
  }
  if(attempt!==choosing||!dialog.open)return
  ui('panel').removeAttribute('aria-busy')
  useLabels(labels)
  saved.language=code
  if(preferences)commitPreferences(preferences)
  else persist()
  applyLanguage()
  if(previous!==code){
    available=[]
    activeTopics=[]
    localDeck=[]
    page=0
    reviewed=false
    if(passage){
      const source=ui('original').lang
      clearPassage()
      showPassage(passage,source,languages,code)
    }
    if(challenge && !finished)showChallenge()
  }
  displayCards()
  if(dialog.open)showGuide(true)
}

function applyLanguage(){
  const copy=welcome[saved.language]
  document.documentElement.lang=saved.language.replace('od-IN','or-IN')
  document.title='Ripple · '+copy.question
  for(const root of [$('header'),ui('lesson').querySelector('.row'),$('.controls'),$('.dock'),ui('suggestions').querySelector('.row'),$('.demo-actions'),$('footer')]){
    localise(root)
  }
  const heading=$('h1')
  if(!heading.dataset.english)heading.dataset.english=heading.innerHTML
  if(saved.language==='en-IN')heading.innerHTML=heading.dataset.english
  else heading.textContent=copy.question
  ui('currentLanguage').textContent=copy.name
  ui('language').setAttribute('aria-label',t('Change language')+' · '+copy.name)
  ui('shuffle').lastChild.textContent=copy.shuffle
  ui('end').textContent=t('End & send')
  for(const button of document.querySelectorAll('.theme-switch')){
    button.title=t('Dark mode')
    button.setAttribute('aria-label',button.title)
  }
  ui('close').setAttribute('aria-label',t('Close'))
  ui('teachBack').setAttribute('aria-label',t('Teach it back'))
  for(const rating of ui('turns').querySelectorAll('.turn-feedback')){
    localise(rating)
    if(rating.classList.contains('saved')){
      rating.querySelector('summary').textContent=t('Thanks! Saved for the next batch.')
    }
  }
  ui('sourceNote').querySelector('small').textContent=t('Tap a sentence or translate the whole passage.')
  ui('mic').title=t('Start voice conversation')
  ui('mic').setAttribute('aria-label',ui('mic').title)
  input.placeholder=t(challenge?.attempts.length===1?'Explain it again with the hint…':challenge?'Explain it in your own words…':'Ask by voice or type here…')
  updateCast()
  idle()
}

// Only the fixed public introduction can be cached. Lesson and mic audio stay out.
async function welcomeAudio(language,speaker,signal){
  const key='/guide-audio/v1/'+language+'/'+encodeURIComponent(speaker)
  let cache
  try{
    cache=await caches.open('ripple-guides-v1')
    const stored=await cache.match(key)
    if(stored)return stored.text()
  }catch{/* Some private browsers disable Cache Storage. */}
  const response=await fetch('/api/tutor',{method:'POST',signal,
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op:'speak',intro:true,language,speech:'intro',speaker})})
  const result=await response.json()
  if(!response.ok||!result.audio)throw Error('No audio')
  cache?.put(key,new Response(result.audio)).catch(()=>{})
  return result.audio
}

function showGuide(play=false){
  const code=saved.language, copy=welcome[code]
  silenceIntro()
  dialog.classList.add('welcome')
  modal(copy.title,`<p class="introLead"></p>
  <ol class="walkthrough">
    <li><span data-step="mic"></span><div></div></li>
    <li><span data-step="send"></span><div></div></li>
    <li><span data-step="volume"></span><div></div></li>
  </ol>
  <small id="audioHint" role="status"></small>
  <button id="listenIntro"></button>
  <button id="startLesson" class="primary"></button>
  <button id="chooseAgain"></button>`)
  ui('panel').querySelector('.introLead').textContent=copy.purpose
  ui('panel').querySelectorAll('[data-step]').forEach((badge,i)=>{
    badge.innerHTML=icon(['mic','arrow','volume'][i])
    badge.nextElementSibling.textContent=[copy.mic,copy.send,copy.listen][i]
    if(i===0){
      const example=document.createElement('small')
      example.textContent='“'+copy.example+'”'
      badge.nextElementSibling.append(example)
    }
  })
  ui('chooseAgain').textContent=copy.choose
  ui('chooseAgain').onclick=chooseLanguage
  ui('startLesson').textContent=copy.start
  ui('startLesson').onclick=()=>{silenceIntro();dialog.close()}
  const listen=ui('listenIntro')
  listen.textContent=t('Play introduction')
  listen.onclick=async()=>{
    if(introRequest)return silenceIntro()
    const controller=new AbortController()
    introRequest=controller
    listen.textContent=copy.stop
    ui('audioHint').textContent=t('Loading audio…')
    try{
      const audio=await welcomeAudio(code,currentVoice(),controller.signal)
      if(controller.signal.aborted)return
      narration.src='data:audio/wav;base64,'+audio
      narration.onended=silenceIntro
      await narration.play()
      if(controller.signal.aborted)return
      ui('audioHint').textContent=''
      dialog.classList.add('narrating')
    }catch(e){
      if(controller.signal.aborted)return
      silenceIntro()
      ui('audioHint').textContent=t(e.name==='NotAllowedError'?'Tap to listen':'Please try again.')
    }
  }
  dialog.scrollTop=0
  ui('startLesson').focus({preventScroll:true})
  if(play)listen.click()
}

ui('language').onclick=chooseLanguage
ui('guide').onclick=()=>{
  if(voice || !player.paused)endVoice()
  showGuide()
}
window.addEventListener('pageshow',event=>{
  if(event.persisted)chooseLanguage()
})

try{useLabels(await loadLabels(saved.language))}catch{saved.language='en-IN'}
applyLanguage()
chooseLanguage()
