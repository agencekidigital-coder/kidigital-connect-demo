const test=require('node:test'),assert=require('node:assert/strict');
const {cropRect}=require('../assets/image-cropper.js');
test('cover and gift crops keep the intended aspect ratio and remain inside the original at all positions',()=>{
 for(const [w,h] of [[1600,900],[800,1800],[2000,1100]])for(const ratio of [16/9,560/1100])for(const zoom of [1,1.5,3])for(const x of [0,50,100])for(const y of [0,50,100]){
  const [left,top,cw,ch]=cropRect(w,h,ratio,zoom,x,y);assert(Math.abs(cw/ch-ratio)<1e-10);assert(left>=0&&top>=0&&left+cw<=w+1e-9&&top+ch<=h+1e-9);
 }
 assert.throws(()=>cropRect(100000,100000));assert.throws(()=>cropRect(0,100));assert.throws(()=>cropRect(10,10,NaN));
 assert.deepEqual(cropRect(1600,900,16/9,1,50,50),[0,0,1600,900]);
});
