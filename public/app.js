import {advanceLesson,lessonContext,clipsFor} from './lesson.mjs'

import {studyPage,showPassage,clearPassage} from './study.mjs?v=2'

const $=selector=>document.querySelector(selector)
const ui=(id)=>document.getElementById(id)
const input=$('input')
const player=new Audio()
const languages={'en-IN':'English','hi-IN':'Hindi','mr-IN':'Marathi','ta-IN':'Tamil','te-IN':'Telugu','bn-IN':'Bengali','gu-IN':'Gujarati','kn-IN':'Kannada','ml-IN':'Malayalam','pa-IN':'Punjabi','od-IN':'Odia'}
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
    if(language!==saved.language)prepareTopics()
  })
}
function nextTopics(){
  const blocked=new Set(recentTopics.map(keyFor))
  const next=[]
  while(next.length<4){
    if(!available.length && !localDeck.length)localDeck=randomOrder(offlineTopics)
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
  prepareTopics()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)prepareTopics()})
let page=0, voice=null, pending, history=[], reviewed=false, latest='', ticket=0

const {cast,personalities}=await fetch('/voices.json').then(response=>response.json())
saved.voices ||= {}
saved.persona ||= 'storyteller'
saved.tone ||= 'auto'
const speeds=[0.5,0.75,0.85,1,1.1,1.25,1.5,1.75,2]
const sample=new Audio()
let previewRequest
function currentVoice(){
  const options=cast[saved.language] || cast['en-IN']
  const preferred=saved.voices[saved.language]
  if(preferred && options.includes(preferred))return preferred
  return saved.language==='en-IN' ? options[1] : options[0]
}
function setRate(audio){
  audio.preservesPitch=true
  audio.defaultPlaybackRate=saved.pace
  audio.playbackRate=saved.pace
}
function changeSpeed(rate){
  saved.pace=rate
  setRate(player)
  setRate(sample)
  ui('speed').textContent=rate+'×'
  if(ui('pace'))ui('pace').value=rate
  persist()
}
function delivery(){
  if(saved.tone!=='auto')return saved.tone
  return ['storyteller','host'].includes(saved.persona)?'happy':'natural'
}
function stopSample(){
  previewRequest?.abort()
  previewRequest=null
  sample.pause()
  if(ui('preview'))ui('preview').textContent='▶ Preview voice'
}
const lines={
  'en-IN':'Did you know a day on Venus lasts longer than its year? Let’s find out why!',
  'hi-IN':'क्या तुम्हें पता है कि शुक्र ग्रह का एक दिन उसके एक साल से भी लंबा है? आओ, जानें क्यों!',
  'mr-IN':'शुक्रावरचा एक दिवस त्याच्या एका वर्षापेक्षा मोठा असतो. असं का बरं?',
  'ta-IN':'வெள்ளி கிரகத்தில் ஒரு நாள் ஒரு வருடத்தை விட நீளமானது. ஏன் தெரியுமா?',
  'te-IN':'శుక్రుడిపై ఒక రోజు ఒక సంవత్సరం కంటే ఎక్కువ. ఎందుకో తెలుసా?',
  'bn-IN':'শুক্র গ্রহের এক দিন তার এক বছরের চেয়েও বড়। কেন জানো?',
  'gu-IN':'શુક્ર પર એક દિવસ એક વર્ષ કરતાં લાંબો છે. કેમ ખબર છે?',
  'kn-IN':'ಶುಕ್ರ ಗ್ರಹದಲ್ಲಿ ಒಂದು ದಿನ ಒಂದು ವರ್ಷಕ್ಕಿಂತ ಉದ್ದವಾಗಿದೆ. ಏಕೆ ಗೊತ್ತಾ?',
  'ml-IN':'ശുക്രനിലെ ഒരു ദിവസം ഒരു വർഷത്തേക്കാൾ നീണ്ടതാണ്. എന്തുകൊണ്ടാണെന്ന് അറിയാമോ?',
  'pa-IN':'ਸ਼ੁੱਕਰ ਗ੍ਰਹਿ ਦਾ ਇੱਕ ਦਿਨ ਇੱਕ ਸਾਲ ਤੋਂ ਵੀ ਲੰਮਾ ਹੈ। ਪਤਾ ਹੈ ਕਿਉਂ?',
  'od-IN':'ଶୁକ୍ର ଗ୍ରହର ଗୋଟିଏ ଦିନ ଗୋଟିଏ ବର୍ଷଠାରୁ ଲମ୍ବା। କାହିଁକି ଜାଣିଛ କି?'
}
async function previewVoice(){
  if(previewRequest)return stopSample()
  if(!player.paused)cancel()
  const request=new AbortController()
  previewRequest=request
  ui('preview').textContent='Stop preview'
  ui('message').textContent='Preparing a sample…'
  try{
    const response=await fetch('/api/tutor',{method:'POST',signal:request.signal,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op:'speak',speech:lines[saved.language],language:saved.language,speaker:currentVoice(),tone:delivery()})})
    const result=await response.json()
    if(request!==previewRequest)return
    if(!result.audio)throw new Error(result.error||'Try another voice.')
    sample.src='data:audio/wav;base64,'+result.audio
    setRate(sample)
    await sample.play()
    ui('message').textContent=''
  }catch(error){
    if(request!==previewRequest)return
    stopSample()
    ui('message').textContent=error.message
  }
}
sample.onended=stopSample
$('dialog').addEventListener('close',stopSample)
function showVoices(){
  ui('speaker').replaceChildren()
  for(const id of cast[saved.language] || cast['en-IN']){
    const [name,lang,...parts]=id.split('_')
    const label=name[0].toUpperCase()+name.slice(1)+' · '+parts.join(' ')
    ui('speaker').add(new Option(label,id))
  }
  ui('speaker').value=currentVoice()
  ui('cast').textContent=ui('speaker').selectedOptions[0].text.split(' · ')[0]
  ui('styleDetail').textContent=personalities[saved.persona].detail
}
function setupVoice(){
  for(const [id,style] of Object.entries(personalities))ui('persona').add(new Option(style.name,id))
  for(const speed of speeds)ui('pace').add(new Option(speed+'×',speed))
  ui('persona').value=saved.persona
  ui('tone').value=saved.tone
  ui('preview').onclick=previewVoice
  showVoices()
}
ui('cast').onclick=()=>ui('settings').click()
ui('speed').onclick=()=>changeSpeed(speeds[(speeds.indexOf(saved.pace)+1)%speeds.length])
changeSpeed(saved.pace)
ui('cast').textContent=currentVoice().split('_')[0].replace(/^./,c=>c.toUpperCase())

function persist(){localStorage.setItem('ripple-v1',JSON.stringify(saved))}
function state(label,hint=''){
  ui('state').parentElement.classList.toggle('ready',label==='Voice tutor ready')
  ui('state').textContent=label
  ui('hint').textContent=hint
}
function idle(){
  if(voice)state('Recording','Tap End & send to submit your question')
  else state('Voice tutor ready',document.body.classList.contains('session')?'Tap the mic or type a follow-up':'')
}
function displayCards(){
  ui('cards').replaceChildren()
  const due=saved.remember && saved.cards.find(c=>c.due<=Date.now())
  if(!activeTopics.length)nextTopics()
  activeTopics.forEach((question,i)=>{
    const button=document.createElement('button')
    button.innerHTML='<svg viewBox="0 0 56 48" fill="none" stroke="#1a2245" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+illustrations[i]+'</svg><span>'+icon('up')+'</span>'
    const review=i===0&&due&&page===0
    button.append(review?'Revisit: '+due.concept:question)
    button.lang=review?'':saved.language
    button.onclick=()=>ask(review?'Quiz me on '+due.concept:button.textContent)
    ui('cards').append(button)
  })
}
ui('shuffle').onclick=()=>{page++;nextTopics();displayCards()}
function bubble(role,content){
  history.push({role,content})
  const item=document.createElement('div')
  item.className=role
  item.textContent=content
  ui('turns').append(item)
  ui('turns').scrollTop=ui('turns').scrollHeight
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
  ask('Explain the main idea of the selected passage in simple words with one example.')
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
  if(!response.ok)throw new Error(data.error||'Service busy. Try again.')
  return data
}
function failed(id,error){
  if(id!==ticket)return
  state('Paused',error.message==='Failed to fetch'?'Check your internet connection and try again.':error.message)
}
let lastSample
let timings={}
async function say(speech,id,language=saved.language,speaker=currentVoice(),trace=startTrace()){
  const started=performance.now()
  const tone=delivery()
  state('Preparing voice','Tap the mic to interrupt')
  try{
    const [opening,...rest]=clipsFor(speech)
    const result=await api('speak',{speech:opening,language,speaker,tone,trace:{...trace,last:rest.length===0}})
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
      return api('speak',{speech:rest[index],language,speaker,tone,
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
    lastSample={receipt:result.receipt,language,speaker,tone,speed:saved.pace,wait:Math.round(performance.now()-started),length:opening.length}
    document.body.classList.add('speaking')
    state('Speaking','Tap the mic to interrupt and start recording')
  }catch(e){
    if(id===ticket)state('Voice paused','Tap Replay to hear this answer. '+(e.name==='NotAllowedError'?'':e.message))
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
}
function showChecks(area,checks){
  const table=document.createElement('table')
  table.className='ideas'
  table.innerHTML='<caption>Ideas in your explanation</caption><thead><tr><th>Idea</th><th>First</th><th>Second</th></tr></thead>'
  for(const check of checks){
    const row=table.insertRow()
    row.insertCell().textContent=check.idea
    for(const label of check.labels){
      const cell=row.insertCell()
      cell.textContent=label[0].toUpperCase()+label.slice(1)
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
    heading.textContent=label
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
    status.textContent='Checking the same two ideas in both attempts…'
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
      status.textContent='Idea check unavailable. You can still compare both attempts below.'
    }
  }
  check()
}
ui('beginChallenge').onclick=()=>{
  if(challenge?.attempts.length===2)return compareAttempts()
  if(challenge){
    challenge=null
    input.placeholder='Ask by voice or type here…'
    showChallenge()
    return
  }
  if(!latest||voice)return
  cancel()
  idle()
  challenge={reference:latest,language:saved.language,topic:latestConcept||history.find(turn=>turn.role==='user')?.content.slice(0,80)||'Lesson',attempts:[]}
  showChallenge()
  input.placeholder='Explain it in your own words…'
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
  input.placeholder=challenge?.attempts.length===1?'Explain it again with the hint…':'Ask by voice or type here…'
  showChallenge()
}
function remember(card){
  if(!saved.remember||!card||!['question','concept','answer'].every(k=>typeof card[k]==='string'&&card[k].trim()))return
  const days=card.mastered===true?5:1
  const comparison=saved.cards.find(c=>c.concept===card.concept)?.comparison
  saved.cards=[{comparison,concept:card.concept.slice(0,80),question:card.question.slice(0,220),answer:card.answer.slice(0,220),due:Date.now()+days*86400000},...saved.cards.filter(c=>c.concept!==card.concept)].slice(0,60)
  persist()
}
async function ask(text,asrMs=0,trace=startTrace()){
  if(voice)return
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
    bubble('assistant',latest)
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
  ui('mic').setAttribute('aria-label','Record a question')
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
      state('Transcribing',clips.length===1?'Reading your question…':'Transcribing part '+(i+1)+' of '+clips.length)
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
      ui('mic').setAttribute('aria-label','End and send recording')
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
  if(voice?.capturing)return voice.finish()
  if(!voice){
    cancel()
    startVoice()
  }
}
ui('end').onclick=()=>voice?.finish()
window.addEventListener('pagehide',endVoice)
function reset(){
  endVoice()
  passage=''
  clearPassage()
  history=[]
  lessonThread={}
  openingQuestion=""
  latest=''
  challenge=null
  latestConcept=''
  ui('teachBack').hidden=true
  ui('beginChallenge').disabled=false
  input.placeholder='Ask by voice or type here…'
  reviewed=false
  ui('turns').replaceChildren()
  ui('lesson').hidden=true
  document.body.classList.remove('session')
  page=0
  displayCards()
}
ui('exampleLesson').onclick=()=>ask('Why does food cook faster in a pressure cooker?')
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
  ui('heading').textContent=title
  ui('panel').innerHTML=html
  ui('panel').onchange=null
  $('dialog').showModal()
}
ui('close').onclick=()=>$('dialog').close()
ui('settings').onclick=()=>{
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
<details><summary>Voice &amp; privacy</summary><p>AI speech from Sarvam’s latest TTS model. Lesson context and audio go to Sarvam for processing. End &amp; send turns off the microphone before uploading your recording. Your attempts stay on this device. Future reviews can include the practice question and its answer.</p></details>`)
  setupVoice()
  if(lastSample){
    const clip=lastSample
    const {language,speed,wait}=clip
    const test=document.createElement('section')
    test.innerHTML='<h2>Voice feedback</h2><small>Save your rating privately with Ripple’s creator. The creator may share ratings, voice settings, request ID and timing with Sarvam in a batch. No audio or lesson text is included.</small><p></p>'
    test.querySelector('p').textContent=language+' · '+speed+'× · Last turn in milliseconds: '+(timings.asrMs?'transcription '+timings.asrMs+' · ':'')+'thinking '+(timings.thinkMs||0)+' · voice to playback '+wait
    const message=document.createElement('small')
    message.setAttribute('role','status')
    if(clip.saved){
      message.textContent='Thanks! Saved for the next batch.'
    }else if(!clip.receipt){
      message.textContent='Feedback unavailable for this clip.'
    }else{
      const select=document.createElement('select')
      select.setAttribute('aria-label','Rate the opening voice clip')
      select.add(new Option('Rate the opening clip…',''))
      for(const label of ['Clear and natural','Awkward pauses','Pronunciation issue','Too fast']){
        select.add(new Option(label,label))
      }
      const save=document.createElement('button')
      save.disabled=true
      save.textContent='Save feedback'
      select.onchange=e=>{
        e.stopPropagation()
        save.disabled=!select.value
      }
      save.onclick=async()=>{
        save.disabled=select.disabled=true
        message.textContent='Saving…'
        try{
          const response=await fetch('/api/tutor',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({op:'feedback',receipt:clip.receipt,rating:select.value,speed,wait_ms:wait})})
          if(!response.ok || !(await response.json()).saved)throw Error('Save failed')
          clip.saved=true
          message.textContent='Thanks! Saved for the next batch.'
          save.remove()
          select.remove()
        }catch{
          save.disabled=select.disabled=false
          message.textContent='Could not save. Try again or rate a new reply.'
        }
      }
      test.append(select,save)
    }
    test.append(message)
    ui('panel').append(test)
  }
  for(const [key,label] of Object.entries(languages))ui('lang').add(new Option(label,key))
  ui('lang').value=saved.language
  ui('pace').value=saved.pace
  ui('remember').checked=saved.remember
  ui('panel').onchange=event=>{
    stopSample()
    if(event.target.id==='speaker')saved.voices[saved.language]=ui('speaker').value
    if(saved.language!==ui('lang').value){
      available=[]
      activeTopics=[]
    }
    saved.language=ui('lang').value
    saved.persona=ui('persona').value
    saved.tone=ui('tone').value
    showVoices()
    ui('message').textContent='Saved on this device'
    changeSpeed(Number(ui('pace').value))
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
    if(card.comparison?.attempts?.length===2){
      const details=document.createElement('details')
      const caption=document.createElement('summary')
      caption.textContent='See both attempts'
      details.append(caption)
      ui('panel').append(details)
      comparison(card.comparison,details)
    }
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
