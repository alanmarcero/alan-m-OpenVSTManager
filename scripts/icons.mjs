import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {WINDOWS_ICON_SIZES,encodeIco} from '../core/win-icon.mjs';
await sharp('assets/icon.svg').png().toFile('assets/icon.png');
const icoFrames=await Promise.all(WINDOWS_ICON_SIZES.map(async size=>({
  size,
  data:await sharp('assets/icon.svg',{density:Math.max(144,size*2)}).resize(size,size).png({compressionLevel:9}).toBuffer(),
})));
await writeFile('assets/icon.ico',encodeIco(icoFrames));
if(process.platform==='darwin'){
  await mkdir('release/icon.iconset',{recursive:true});
  for(const size of [16,32,128,256,512])for(const scale of [1,2]){
    await sharp('assets/icon.svg').resize(size*scale).png().toFile(`release/icon.iconset/icon_${size}x${size}${scale===2?'@2x':''}.png`);
  }
  execFileSync('iconutil',['-c','icns','release/icon.iconset','-o','assets/icon.icns']);
}
