// All assets are same-origin. No frame data leaves this module.
const asset=p=>new URL('./form-assets-v1/'+p,import.meta.url).href;
function script(src){return new Promise((resolve,reject)=>{
  const tag=document.createElement('script');tag.src=asset(src);tag.onload=resolve;tag.onerror=()=>{tag.remove();reject(new Error('Pose runtime failed to load'));};document.head.append(tag);
});}
export async function openPose(){
  if(!window.tf)await script('tf.min.js');
  const tf=window.tf;
  try{
    if(!tf.wasm)await script('tf-backend-wasm.min.js');
    tf.wasm.setWasmPaths(asset(''));
    await tf.setBackend('wasm');
    await tf.ready();
  }catch{await tf.setBackend('cpu');await tf.ready();}
  const model=await tf.loadGraphModel(asset('model.json'));
  const side=model.inputs[0]?.shape?.[1]||192;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error('Canvas unavailable');
  const map={5:11,6:12,11:23,12:24,13:25,14:26,15:27,16:28};
  function estimate(image){
    const w=image.videoWidth||image.width,h=image.videoHeight||image.height;
    if(!w||!h)return [];
    const scale=Math.min(side/w,side/h), dw=Math.round(w*scale), dh=Math.round(h*scale);
    const ox=Math.floor((side-dw)/2),oy=Math.floor((side-dh)/2);
    ctx.fillStyle='#000';ctx.fillRect(0,0,side,side);ctx.drawImage(image,ox,oy,dw,dh);
    const pts=tf.tidy(()=>{
      const input=tf.browser.fromPixels(ctx.getImageData(0,0,side,side)).expandDims(0);
      const r=model.predict(input);
      return (Array.isArray(r)?r[0]:r).dataSync().slice();
    });
    const pose=[];
    for(const [i,j] of Object.entries(map))pose[j]={x:(pts[i*3+1]*side-ox)/dw,y:(pts[i*3]*side-oy)/dh,visibility:pts[i*3+2]};
    return [pose];
  }
  // Wait for first inference before telling the user the camera is ready.
  estimate(canvas);
  return {estimate, backend:tf.getBackend()};
}
