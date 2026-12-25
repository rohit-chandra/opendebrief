const fs=require('fs'),path=require('path');const sherpa=require('sherpa-onnx-node');
const [,,dir,name,threads]=process.argv;
const light=name.includes('x-asr');
const w=fs.readFileSync(path.join(__dirname,'../../test/voices/them.wav'));let i=12;while(w.toString('latin1',i,i+4)!=='data')i+=8+w.readUInt32LE(i+4);
const n=(w.length-i-8)>>1,x=new Float32Array(n);for(let k=0;k<n;k++)x[k]=w.readInt16LE(i+8+2*k)/32768;
const f=(s)=>path.join(dir,s);
const t0=Date.now();
const r=new sherpa.OnlineRecognizer({featConfig:{sampleRate:16000,featureDim:light?80:128},modelConfig:{transducer:{encoder:f('encoder.int8.onnx'),decoder:f(light?'decoder.onnx':'decoder.int8.onnx'),joiner:f('joiner.int8.onnx')},tokens:f('tokens.txt'),numThreads:+threads,provider:'cpu',debug:0},decodingMethod:'greedy_search'});
const load=Date.now()-t0;const s=r.createStream();if(!light&&name.includes('3.5'))s.setOption('language','en');
const c0=process.cpuUsage(),t1=Date.now();
for(let o=0;o<n;o+=1600){s.acceptWaveform({sampleRate:16000,samples:x.slice(o,o+1600)});while(r.isReady(s))r.decode(s);}
const c=process.cpuUsage(c0),sec=n/16000,wall=(Date.now()-t1)/1000;
console.log(`BENCH ${name} threads=${threads} audio=${sec.toFixed(1)}s wall=${wall.toFixed(1)}s rate=${(wall/sec).toFixed(2)} cpu=${((c.user+c.system)/1e6/sec).toFixed(2)} load=${load}ms | ${r.getResult(s).text.slice(0,120)}`);
