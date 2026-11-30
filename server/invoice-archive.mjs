import {Buffer} from 'node:buffer';
export const PDF_RENDER_VERSION='naitea-test-2026-11-30-v1';
export const digest=async data=>Buffer.from(await crypto.subtle.digest('SHA-256',data)).toString('hex');
export async function decodeArchive(file){
 if(!file||typeof file.base64!=='string'||file.base64.length>4100000||!/^[A-Za-z0-9+/=\r\n]+$/.test(file.base64)||!/^[a-f0-9]{64}$/.test(file.sha256||'')||!/^[a-z0-9._-]{1,60}$/.test(file.renderVersion||''))throw Error('INVALID_ARCHIVE');
 const bytes=Buffer.from(file.base64,'base64');
 if(bytes.length<1000||bytes.length>3000000||bytes.subarray(0,5).toString()!=='%PDF-'||await digest(bytes)!==file.sha256)throw Error('INVALID_ARCHIVE');
 return bytes;
}
