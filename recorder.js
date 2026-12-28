// Buffer only while connected. The audio output stays silent.
class Recorder extends AudioWorkletProcessor{
  constructor(){
    super()
    this.buf=new Int16Array(512)
    this.pos=0
  }
  process(inputs){
    const samples=inputs[0]?.[0]
    if(samples)for(const v of samples){
      this.buf[this.pos++]=Math.max(-32768,Math.min(32767,Math.round(v*32768)))
      if(this.pos===this.buf.length){
        this.port.postMessage(this.buf,[this.buf.buffer])
        this.buf=new Int16Array(512);this.pos=0
      }
    }
    return true
  }
}
registerProcessor('jarvis-pcm',Recorder)
