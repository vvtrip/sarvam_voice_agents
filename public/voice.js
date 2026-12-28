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
      this.consume(event.data)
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
    this.capturing=false
    this.peak=0
    this.quiet=0
  }

  consume(frame){
    if(!this.capturing || this.closed)return
    let power=0
    for(const value of frame)power+=value*value
    const level=Math.sqrt(power/frame.length)
    this.parts.push(frame)
    this.peak=Math.max(this.peak,level)
    this.quiet=level<.0001 ? this.quiet+1 : 0
    this.onLevel(level,null,this.parts.length*frame.length/this.context.sampleRate)
  }

  record(){
    this.reset()
    this.capturing=true
    this.onStart()
  }

  finish(clipFrames=750){
    if(!this.capturing)return
    const frames=this.parts.slice(0,this.parts.length-Math.max(0,this.quiet-7))
    const audible=this.peak>.00001
    this.reset()
    if(!audible || frames.length<3){
      this.onLevel(0,'No speech captured. Check the microphone and try again.')
      return
    }
    // Break long recordings into short WAVs only after the learner sends them.
    const clips=[]
    const perClip=Math.ceil(frames.length/Math.ceil(frames.length/clipFrames))
    for(let offset=0;offset<frames.length;offset+=perClip){
      const part=frames.slice(offset,offset+perClip)
      const samples=new Float32Array(part.length*512)
      part.forEach((frame,i)=>samples.set(frame,i*512))
      clips.push(encodeWave(samples,this.context.sampleRate))
    }
    this.onTurn(clips)
  }

  stop(){
    this.closed=true
    this.reset()
    clearInterval(this.timer)
    this.node?.port.close()
    this.node?.disconnect()
    this.source?.disconnect()
    this.stream?.getTracks().forEach(track=>track.stop())
    this.context?.close()
  }
}
