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
  put(20,65537)
  put(24,rate)
  put(28,rate*2)
  put(32,1048592)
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
  async start(onStart,onTurn) {
    this.context = new AudioContext({sampleRate:16000})
    await this.context.resume()
    const stream = await navigator.mediaDevices.getUserMedia({audio:{
      echoCancellation:true, noiseSuppression:true, autoGainControl:true
    }})
    if(this.closed) {
      stream.getTracks().forEach(track=>track.stop())
      return
    }
    this.stream=stream
    this.source=this.context.createMediaStreamSource(stream)
    this.processor=this.context.createScriptProcessor(1024,1,1)
    this.source.connect(this.processor)
    this.processor.connect(this.context.destination)
    this.reset()
    this.processor.onaudioprocess=event=>{
      if(this.closed || document.querySelector("dialog[open] #preview"))return
      const chunk=event.inputBuffer.getChannelData(0).slice()
      const strength=Math.sqrt(chunk.reduce((sum,n)=>sum+n*n,0)/chunk.length)
      const playing=document.body.classList.contains('speaking')
      if(strength>(playing?.052:.019)){
        this.voiced++
        this.quiet=0
      }else{
        this.quiet++
        this.voiced=0
      }
      this.parts.push(chunk)
      if(!this.capturing){
        if(this.parts.length>6)this.parts.shift()
        if(this.voiced >= (playing?3:2)){
          this.capturing=true
          onStart()
        }
      }else if(this.quiet>=13 || this.parts.length*1024>=this.context.sampleRate*25){
        this.flush(onTurn)
      }
    }
    this.finish=()=>this.flush(onTurn)
  }
  reset(){
    this.parts=[]
    this.quiet=this.voiced=0
    this.capturing=false
  }
  flush(callback){
    if(!this.capturing)return
    const audio=encodeWave(new Float32Array(this.parts.length*1024).map((_,i)=>this.parts[i>>10][i%1024]),this.context.sampleRate)
    this.reset()
    callback(audio)
  }
  stop(){
    this.closed=true
    this.processor?.disconnect()
    this.source?.disconnect()
    this.stream?.getTracks().forEach(track=>track.stop())
    this.context?.close()
  }
}
