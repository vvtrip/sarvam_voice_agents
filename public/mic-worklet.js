// Run off the UI thread so animation and transcript rendering cannot block capture.
class MicFrames extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frame=new Float32Array(512)
    this.offset=0
  }
  process(inputs){
    const channel=inputs[0]?.[0]
    if(channel){
      for(const sample of channel){
        this.frame[this.offset++]=sample
        if(this.offset===this.frame.length){
          this.port.postMessage(this.frame,[this.frame.buffer])
          this.frame=new Float32Array(512)
          this.offset=0
        }
      }
    }
    // Leave the output silent to prevent microphone feedback.
    return true
  }
}
registerProcessor('mic-frames',MicFrames)
