// Short, mono PCM turns let Chrome send WAV regardless of its recording codec.
function encodeWave(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const label = (offset, text) => [...text].forEach((letter,i)=>view.setUint8(offset+i,letter.charCodeAt(0)))
  const put = (offset,value)=>view.setUint32(offset,value,true)
  label(0,'RIFF')
  put(4,buffer.byteLength-8)
  label(8,'WAVEfmt ')
  put(16,16)
  view.setUint16(20,1,true) // Linear PCM
  view.setUint16(22,1,true) // Mono
  put(24,rate)
  put(28,rate*2)
  view.setUint16(32,2,true) // Two bytes per mono frame
  view.setUint16(34,16,true)
  label(36,'data')
  put(40,samples.length*2)
  samples.forEach((value,index)=>view.setInt16(44+index*2,Math.max(-1,Math.min(1,value))*32767,true))
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for(let start=0;start<bytes.length;start+=16384) {
    binary += String.fromCharCode(...bytes.subarray(start,start+16384))
  }
  return btoa(binary)
}

class Conversation {
  async start(onStart,onTurn,onLevel,onError) {
    this.onStart=onStart
    this.onTurn=onTurn
    this.onLevel=onLevel
    this.context=new AudioContext({sampleRate:16000})
    await this.context.resume()
    if(this.closed)return
    const stream=await navigator.mediaDevices.getUserMedia({audio:{
      echoCancellation:true,noiseSuppression:true,autoGainControl:true
    }})
    if(this.closed){
      stream.getTracks().forEach(track=>track.stop())
      return
    }
    this.stream=stream
    const track=stream.getAudioTracks()[0]
    const problem=()=>{if(!this.closed)onError('Microphone disconnected. Tap to reconnect.')}
    track.onended=problem
    track.onmute=()=>{if(!this.closed)onLevel(0,'Microphone muted by Chrome or device')}
    await this.context.audioWorklet.addModule('/mic-worklet.js')
    if(this.closed)return
    this.source=this.context.createMediaStreamSource(stream)
    this.node=new AudioWorkletNode(this.context,'mic-frames')
    this.node.onprocessorerror=problem
    this.source.connect(this.node)
    this.node.connect(this.context.destination)
    this.reset()
    this.lastFrame=performance.now()
    this.node.port.onmessage=event=>{
      if(this.closed)return
      this.lastFrame=performance.now()
      if(document.querySelector('dialog[open] #preview'))return
      this.consume(event.data,document.body.classList.contains('speaking'))
    }
    this.timer=setInterval(()=>{
      if(this.closed || document.hidden)return
      if(this.context.state!=='running' || performance.now()-this.lastFrame>3000){
        onError('Chrome stopped sending audio. Tap the mic to reconnect.')
      }
    },1000)
  }

  reset(){
    this.parts=[]
    this.voiced=this.quiet=this.peak=0
    this.capturing=false
    this.manual=false
  }

  consume(frame,playing){
    let power=0
    for(const value of frame)power+=value*value
    const level=Math.sqrt(power/frame.length)
    this.onLevel(level)
    // A noise burst must not start a new turn while the last one is uploading.
    if(this.transcribing)return
    this.parts.push(frame)
    if(!this.capturing){
      // Retain the first syllable, including quiet sounds before the trigger.
      if(this.parts.length>15)this.parts.shift()
      // Track background sound, so a fan doesn't hold the mic open for 25s.
      this.floor ??= .001
      if(level<this.floor*3 || !this.voiced){
        this.floor+=.045*(Math.min(level,.018)-this.floor)
      }
      const threshold=playing ? .035 : Math.max(.0035,this.floor*2.4)
      this.voiced=level>threshold ? this.voiced+1 : Math.max(0,this.voiced-1)
      if(this.voiced>=(playing?4:2)){
        this.capturing=true
        this.peak=level
        this.onStart()
      }
      return
    }
    this.peak=Math.max(this.peak,level)
    this.quiet=level<Math.max(.003,this.floor*1.65) ? this.quiet+1 : 0
    if((!this.manual && this.quiet>=17) || this.parts.length*512>=this.context.sampleRate*25){
      this.finish()
    }
  }

  record(){
    this.reset()
    this.capturing=true
    this.manual=true
    this.onStart()
  }

  finish(){
    if(!this.capturing)return
    const frames=this.parts
    const audible=this.peak>.00001
    this.reset()
    if(!audible || frames.length<3){
      this.onLevel(0,'No audio captured. Check your input device and try again.')
      return
    }
    const samples=new Float32Array(frames.length*512)
    frames.forEach((frame,index)=>samples.set(frame,index*512))
    this.transcribing=true
    Promise.resolve(this.onTurn(encodeWave(samples,this.context.sampleRate)))
      .finally(()=>{this.transcribing=false})
  }

  stop(){
    this.closed=true
    clearInterval(this.timer)
    this.node?.port.close()
    this.node?.disconnect()
    this.source?.disconnect()
    this.stream?.getTracks().forEach(track=>track.stop())
    this.context?.close()
  }
}
