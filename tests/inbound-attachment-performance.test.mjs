import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {loadFunctions} from './helpers/frontend-runtime.mjs';
const gas=fs.readFileSync(new URL('../gas/Code.js',import.meta.url),'utf8');
const attachments=fs.readFileSync(new URL('../frontend/attachments.js',import.meta.url),'utf8');
function client() {const c=vm.createContext({window:{},setTimeout,clearTimeout});vm.runInContext(attachments,c);return c.window.SeungjinAttachments;}
function runtime({cacheUnavailable=false}={}) {
 const cache=new Map(),folders=new Map(),writes=[],searches=[],decodes=[];let serial=0,fail='';
 function folder(name,parent,id='folder-'+serial++) {
  const value={name,parent,id,isTrashed:()=>false,getId:()=>id,getName:()=>name,getUrl:()=>`https://drive.google.com/drive/folders/${id}`,
   getFoldersByName:n=>{searches.push(n);const found=[...folders.values()].find(x=>x.parent===value&&x.name===n);return {hasNext:()=>Boolean(found),next:()=>found};},createFolder:n=>folder(n,value),
   createFile:blob=>{const bytes=Buffer.from(blob.bytes),content=bytes.toString();if(content===fail)throw Error('Drive interrupted');const fileId='file-'+writes.length;writes.push({bytes,name:blob.name,mimeType:blob.mimeType});return {setDescription:value=>{writes.at(-1).description=value;},getUrl:()=>`https://drive.google.com/file/d/${fileId}/view`};}
  };folders.set(id,value);return value;
 }
 folder('root',null,'root');
 const c=loadFunctions(gas,['driveFolderFastCacheKey_','readCachedDriveFolderFast_','writeCachedDriveFolderFast_','clearCachedDriveFolderFast_','isDriveMultipartUploadAvailable_','resolveInboundDriveTargetFolder_','makeInboundDriveUploadRequest_','createInboundDriveFiles_','inboundUploadCacheKey_','readInboundUploadCache_','rememberInboundUpload_','uploadInboundInvoice_','uploadInboundInvoice','uploadInboundDefectPhotos','uploadInboundDefectPhotos_','getOrCreateDriveFolderPath_','sanitizeDriveName_','getFileExtension_'],{
  CONFIG:{ENV:'dev',DRIVE_ROOT_FOLDER_ID:'root',DEFECT_PHOTO_ROOT_FOLDER_ID:'root'},Session:{getScriptTimeZone:()=> 'Asia/Seoul'},console:{info(){}},
  dash_:value=>String(value||'-'),Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],base64EncodeWebSafe:value=>Buffer.from(value).toString('base64url'),
   base64Decode:data=>{decodes.push(data);return [...Buffer.from(data,'base64')];},newBlob:(bytes,mimeType,name)=>({bytes,mimeType,name}),formatDate:()=> '2026-10-28'},
  CacheService:{getScriptCache:()=>{if(cacheUnavailable)throw Error('cache down');return {get:key=>cache.get(key),getAll:keys=>Object.fromEntries(keys.map(k=>[k,cache.get(k)])),put:(k,v,ttl)=>{assert.equal(ttl,21600);cache.set(k,v);},putAll:(values,ttl)=>{assert.equal(ttl,21600);Object.entries(values).forEach(([k,v])=>cache.set(k,v));},remove:k=>cache.delete(k)};}},
  DriveApp:{getFolderById:id=>{const f=folders.get(id);if(!f)throw Error('missing folder');return f;}}
 });return {c,writes,searches,decodes,cache,setFail:value=>{fail=value;}};
}
const file=(content,id=content)=>({name:`${id}.jpg`,mimeType:'image/jpeg',data:Buffer.from(content).toString('base64'),uploadId:`upload-id-${id}`});
const payload={productName:'누니 테스트',clientName:'업체 A',inboundDate:'2026-10-28',managementId:''};
test('명세서는 데이터 해독 한 번으로 원본 바이트·형식·설명을 보존한다',()=>{
 const r=runtime(),f=file('invoice');const result=r.c.uploadInboundInvoice({...payload,invoiceFile:f});
 assert.equal(r.decodes.length,1);assert.equal(r.writes.length,1);assert.equal(r.writes[0].bytes.toString(),'invoice');assert.equal(r.writes[0].mimeType,'image/jpeg');assert.match(r.writes[0].description,/관리ID/);assert.match(result.invoiceFileUrl,/file-0/);assert.ok(Number.isFinite(result.timingMs.total));
 r.searches.length=0;const retry=r.c.uploadInboundInvoice({...payload,invoiceFile:f});assert.equal(r.writes.length,1);assert.equal(r.searches.length,0);assert.equal(retry.invoiceFileUrl,result.invoiceFileUrl);
});
test('같은 날짜의 다른 거래처는 공통 경로를 다시 찾지 않고 거래처 폴더만 찾는다',()=>{
 const r=runtime();r.c.uploadInboundInvoice({...payload,invoiceFile:file('invoice-a')});assert.equal(r.searches.length,4);r.searches.length=0;
 r.c.uploadInboundInvoice({...payload,clientName:'업체 B',invoiceFile:file('invoice-b')});assert.deepEqual(r.searches,['업체 B']);assert.equal(r.writes.length,2);
});
test('불량사진 네 장을 한 요청에서 검증하고 해독·폴더 탐색을 파일마다 반복하지 않는다',()=>{
 const r=runtime(),files=['one','two','three','four'].map(s=>file(s)),result=r.c.uploadInboundDefectPhotos({...payload,defectFiles:files});
 assert.equal(result.uploadedCount,4);assert.equal(r.decodes.length,4);assert.equal(r.searches.length,3);assert.equal(r.writes.length,4);assert.deepEqual(r.writes.map(w=>w.bytes.toString()),['one','two','three','four']);assert.match(result.defectPhotoUrls,/folders/);
});
test('묶음 중간 실패와 응답 유실 뒤 재시도는 완료 파일을 다시 만들지 않는다',()=>{
 const r=runtime(),files=[file('first'),file('second'),file('third')],p={...payload,defectFiles:files};r.setFail('second');
 assert.throws(()=>r.c.uploadInboundDefectPhotos(p),/interrupted/);assert.deepEqual(r.writes.map(w=>w.bytes.toString()),['first']);
 r.setFail('');const saved=r.c.uploadInboundDefectPhotos(p);assert.equal(r.writes.length,3);assert.equal(saved.uploadedCount,3);
 const retry=r.c.uploadInboundDefectPhotos(p);assert.equal(r.writes.length,3);assert.equal(saved.defectPhotoUrls,retry.defectPhotoUrls);
});
test('파일 데이터나 거래처가 다르면 완료 캐시를 잘못 재사용하지 않는다',()=>{
 const r=runtime(),f=file('first','same-id');r.c.uploadInboundInvoice({...payload,invoiceFile:f});
 r.c.uploadInboundInvoice({...payload,invoiceFile:{...f,data:Buffer.from('other').toString('base64')}});
 r.c.uploadInboundInvoice({...payload,clientName:'업체 B',invoiceFile:f});assert.equal(r.writes.length,3);
});
test('캐시 장애가 있어도 정상 경로와 파일로 업로드하며 잘못된 파일은 먼저 거절한다',()=>{
 const r=runtime({cacheUnavailable:true}),files=[file('first'),file('second')];assert.equal(r.c.uploadInboundDefectPhotos({...payload,defectFiles:files}).uploadedCount,2);
 const before=r.writes.length;assert.throws(()=>r.c.uploadInboundDefectPhotos({...payload,defectFiles:[files[0],{...files[1],mimeType:'text/plain'}]}));assert.equal(r.writes.length,before);
});
test('사진 여덟 장은 한 번의 서버 요청으로 전송하고 큰 파일은 별도 묶음에 둔다',async()=>{
 const api=client(),files=Array.from({length:8},(_,i)=>file('photo-'+i)),groups=api.groupUploadFiles(files);assert.equal(groups.length,1);
 let requests=0;const uploaded=await api.uploadBatch(groups,group=>{requests++;return Promise.resolve(group.length);});assert.equal(requests,1);assert.deepEqual(Array.from(uploaded),[8]);
 const large={data:'x'.repeat(5*1024*1024)};assert.deepEqual(Array.from(api.groupUploadFiles([large,large,file('small')]),g=>g.length),[1,2]);
});
test('Drive REST 캐시 적중 시 DriveApp 폴더 조회 없이 바로 8장 일괄 업로드하고 404 시 자동 복구한다',()=>{
 const cache=new Map(),folders=new Map(),fetchBatches=[];let driveAppCalls=0,serial=0,failFirst404=false;
 function folder(name,parent,id='folder-'+serial++) {
  const value={name,parent,id,isTrashed:()=>false,getId:()=>id,getName:()=>name,getUrl:()=>`https://drive.google.com/drive/folders/${id}`,
   getFoldersByName:n=>{const found=[...folders.values()].find(x=>x.parent===value&&x.name===n);return {hasNext:()=>Boolean(found),next:()=>found};},
   createFolder:n=>folder(n,value)};
  folders.set(id,value);return value;
 }
 folder('root',null,'root');
 const c=loadFunctions(gas,['driveFolderFastCacheKey_','readCachedDriveFolderFast_','writeCachedDriveFolderFast_','clearCachedDriveFolderFast_','isDriveMultipartUploadAvailable_','resolveInboundDriveTargetFolder_','makeInboundDriveUploadRequest_','createInboundDriveFiles_','inboundUploadCacheKey_','readInboundUploadCache_','rememberInboundUpload_','uploadInboundInvoice_','uploadInboundInvoice','uploadInboundDefectPhotos','uploadInboundDefectPhotos_','getOrCreateDriveFolderPath_','sanitizeDriveName_','getFileExtension_'],{
  CONFIG:{ENV:'dev',DRIVE_ROOT_FOLDER_ID:'root',DEFECT_PHOTO_ROOT_FOLDER_ID:'root'},Session:{getScriptTimeZone:()=> 'Asia/Seoul'},console:{info(){}},
  dash_:value=>String(value||'-'),
  Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],base64EncodeWebSafe:value=>Buffer.from(value).toString('base64url'),
   base64Decode:data=>[...Buffer.from(data,'base64')],newBlob:(bytes,mimeType,name)=>({getBytes:()=>Array.isArray(bytes)?bytes:[...Buffer.from(String(bytes))],bytes,mimeType,name}),
   getUuid:()=>'11111111-2222-3333-4444-555555555555',formatDate:()=> '2026-12-16'},
  CacheService:{getScriptCache:()=>({get:key=>cache.get(key),getAll:keys=>Object.fromEntries(keys.map(k=>[k,cache.get(k)])),put:(k,v)=>cache.set(k,v),putAll:values=>Object.entries(values).forEach(([k,v])=>cache.set(k,v)),remove:k=>cache.delete(k)})},
  DriveApp:{getFolderById:id=>{driveAppCalls++;const f=folders.get(id);if(!f)throw Error('missing');return f;}},
  ScriptApp:{getOAuthToken:()=>'test-token'},
  UrlFetchApp:{fetchAll:reqs=>{
   fetchBatches.push(reqs.length);
   return reqs.map((_,i)=>{
    if(failFirst404){failFirst404=false;return {getResponseCode:()=>404,getContentText:()=>'{}'};}
    return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id:'rest-file-'+fetchBatches.length+'-'+i,webViewLink:'https://drive.google.com/file/d/rest-'+i+'/view'})};
   });
  }}
 });
 // 1st upload warms folder cache
 const first=c.uploadInboundDefectPhotos({...payload,defectFiles:[file('a'),file('b')]});
 assert.equal(first.uploadedCount,2);assert.ok(driveAppCalls>0);
 // 2nd upload (8 photos) hits fast folder cache: ZERO DriveApp calls and ONE 8-photo fetchAll batch!
 driveAppCalls=0;fetchBatches.length=0;
 const eight=Array.from({length:8},(_,i)=>file('p-'+i,'u-'+i));
 const second=c.uploadInboundDefectPhotos({...payload,defectFiles:eight});
 assert.equal(second.uploadedCount,8);
 assert.equal(driveAppCalls,0);
 assert.deepEqual(fetchBatches,[8]);
 // Stale cached folder returning 404 automatically re-resolves via DriveApp and succeeds.
 failFirst404=true;driveAppCalls=0;
 const recovered=c.uploadInboundDefectPhotos({...payload,defectFiles:[file('rec-1','rec-u1')]});
 assert.equal(recovered.uploadedCount,1);
 assert.ok(driveAppCalls>0);
});
