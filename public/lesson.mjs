// Per-topic working memory lives only in this tab, even if review cards are disabled.
export function advanceLesson(previous, turn, question){
  const short=(s,n)=>typeof s==='string'?s.trim().slice(0,n):''
  const next=turn.thread || {}
  const old=next.switched===true ? {} : previous
  const concept=short(turn.memory?.concept,80)||short(turn.topic,80)||old.concept||''
  const idea=short(next.takeaway,160)
  const covered=[...(old.covered||[])]
  if(idea && !covered.includes(idea))covered.push(idea)
  const questionAtEnd=turn.speech.match(/[^.!?।؟]*[?؟]\s*$/u)?.[0]
  return {
    goal:old.goal||short(question,300),
    concept,
    covered:covered.slice(-6),
    difficulty:typeof next.difficulty==='string'?short(next.difficulty,160):old.difficulty||'',
    anchor:short(next.anchor,120)||old.anchor||'',
    waitingFor:short(questionAtEnd,220),
    lastAction:short(turn.action,24),
    turns:(old.turns||0)+1,
  }
}

export function lessonContext(history,lesson,cards,remember,now=Date.now()){
  const historyWindow=[]
  let remaining=12800
  for(const item of history.slice(-14).reverse()){
    if(item.content.length>remaining)break
    historyWindow.unshift(item)
    remaining-=item.content.length
  }
  const terms=new Set((lesson.concept+' '+(history.at(-1)?.content||'')).toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]{3,}/gu)||[])
  const related=card=>card.concept===lesson.concept||
    card.concept.toLowerCase().split(/\s+/).some(word=>terms.has(word))
  const practice=remember?cards.filter(related).sort((a,b)=>
    Number(b.concept===lesson.concept)-Number(a.concept===lesson.concept)||a.due-b.due
  ).slice(0,3).map(({concept,question,answer,due})=>({concept,question,answer,due:due<=now})):[]
  return {history:historyWindow,cards:practice}
}

export function clipsFor(speech){
  // Preserve the complete transcript. Never split a surrogate pair or a decimal.
  const pieces=[]
  let text=speech.trim()
  while(text){
    const chars=Array.from(text)
    const head=chars.slice(0,480).join('')
    const ends=[...head.matchAll(/[.!?।؟。](?=\s|$)/gu)].map(m=>m.index+1)
    let cut=head.length
    if(!pieces.length){
      const first=ends.find(n=>n>=15 && n<=150 && text.length-n>=25)
      if(first)cut=first
    }
    if(cut===head.length && chars.length>480){
      cut=ends.filter(n=>n>80).at(-1)||head.lastIndexOf(' ')
      if(cut<80)cut=head.length
    }
    pieces.push(text.slice(0,cut).trim())
    text=text.slice(cut).trim()
  }
  return pieces
}
