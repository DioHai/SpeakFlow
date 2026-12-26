class Capture extends AudioWorkletProcessor{
 constructor(){super();this.block=new Float32Array(320);this.i=0}
 process(inputs){
  for(const v of inputs[0][0]||[]){
   this.block[this.i++]=v;
   if(this.i===320){this.port.postMessage(this.block);this.i=0}
  }
  return true;
 }
}
registerProcessor('capture',Capture);
