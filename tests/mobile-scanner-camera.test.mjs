import assert from 'node:assert/strict';
import test from 'node:test';
import { loadFunctions, mobileSource } from './helpers/frontend-runtime.mjs';

function camera(id,label,focusModes=['continuous','single-shot']) {
 const settings={deviceId:id,focusMode:focusModes[0]}; const calls=[];
 const track={label,readyState:'live',getSettings:()=>({...settings}),getCapabilities:()=>({focusMode:focusModes}),
 getConstraints:()=>({}),applyConstraints:async c=>{calls.push(c);const mode=c.focusMode?.exact||c.advanced?.find(x=>x.focusMode)?.focusMode;if(mode)settings.focusMode=mode;},
 stop(){this.readyState='ended'},addEventListener(){}};
 return {track,calls,stream:{getVideoTracks:()=>[track],getTracks:()=>[track]}};
}
function runtime(devices=[],initialId='wide') {
 const requests=[];const streams=[];const stored=new Map();const timers=[];
 const app=loadFunctions(mobileSource,['getScannerCameraScore','requestScannerCamera','getScannerStream','getReusableScannerStream','renderScannerCameraSwitch','tuneScannerCamera','applyScannerTrackControls','applyScannerCenterFocus','scheduleScannerCameraTuning','clearScannerCameraTuning'],{
 state:{scannerInputMode:'camera',scannerCameraGeneration:0,scannerCameraDevices:[],scannerPreferredCameraId:'',scannerTuneTimers:[]},
 elements:{scannerScreen:{hidden:false}},document:{hidden:false},SCANNER_CAMERA_KEY:'camera',scannerTrackControlQueues:new WeakMap(),
 localStorage:{getItem:k=>stored.get(k)},window:{setTimeout:f=>{timers.push(f);return timers.length},clearTimeout(){}},syncScannerTorchControl(){},
 navigator:{mediaDevices:{getSupportedConstraints:()=>({focusMode:true,pointsOfInterest:true}),enumerateDevices:async()=>devices,
 getUserMedia:async constraints=>{requests.push(constraints);const id=constraints.video.deviceId?.exact||initialId;const d=devices.find(x=>x.deviceId===id)||{label:'Rear camera'};const c=camera(id,d.label);streams.push(c);return c.stream;}}}
 });return{app,requests,streams,timers};
}
const devices=[{kind:'videoinput',deviceId:'ultra',label:'Rear ultra wide camera'},{kind:'videoinput',deviceId:'wide',label:'Rear wide camera'},{kind:'videoinput',deviceId:'tele',label:'Rear telephoto camera'},{kind:'videoinput',deviceId:'front',label:'Front camera'}];

test('카메라가 재생되면 초점 조정 응답을 기다리지 않고 QR 인식을 시작한다', async () => {
 const calls = [];
 const focusing = Promise.withResolvers();
 const {stream} = camera('wide', 'Rear wide');
 const app = loadFunctions(mobileSource, ['startScannerCamera'], {
  state: {scannerCameraGeneration:0,scannerInputMode:'camera'}, document:{hidden:false},
  elements:{scannerScreen:{hidden:false},scannerVideo:{play:async()=>calls.push('preview')}},
  navigator:{mediaDevices:{getUserMedia(){}}}, syncScannerTorchControl(){}, renderScannerCameraSwitch(){},
  ensureQrDecoderLoaded:async()=>{}, getScannerStream:async()=>stream,
  tuneScannerCamera:()=>{calls.push('focus');return focusing.promise;},
  scheduleScannerCameraTuning:()=>calls.push('refocus'), startBarcodeDetection:()=>calls.push('scan')
 });
 const opening = app.startScannerCamera();
 await new Promise(setImmediate);
 try {
  assert.deepEqual(calls.slice(0, 2), ['preview', 'scan']);
  assert.equal(app.state.scannerCameraRequestPending, false);
 } finally {
  focusing.resolve();
  await opening;
 }
});

test('S21처럼 여러 렌즈가 있으면 초광각 대신 기본 광각을 선택하고 기존 스트림을 종료한다',async()=>{
 const {app,requests,streams}=runtime(devices,'ultra');const stream=await app.getScannerStream();
 assert.equal(requests[1].video.deviceId.exact,'wide');assert.equal(stream.getVideoTracks()[0].getSettings().deviceId,'wide');assert.equal(streams[0].track.readyState,'ended');
 assert.deepEqual(Array.from(app.state.scannerCameraDevices,d=>d.deviceId),['wide','tele','ultra']);
 assert.equal(requests[0].video.width.min,undefined);assert.equal(requests[0].video.width.ideal,1280);
});
test('Android camera2 후면 번호와 저장된 사용자 렌즈 선택을 구분한다',async()=>{
 const {app}=runtime();assert.ok(app.getScannerCameraScore({label:'camera2 0, facing back'})>app.getScannerCameraScore({label:'camera2 2, facing back'}));
 const saved=runtime(devices);saved.app.state.scannerPreferredCameraId='tele';await saved.app.getScannerStream();assert.equal(saved.requests[1].video.deviceId.exact,'tele');
});
test('기본 후면 카메라가 이미 선택되어 있거나 기기 목록 조회가 불가하면 다시 열지 않는다',async()=>{
 const {app,requests}=runtime(devices);await app.getScannerStream();await app.getScannerStream();assert.equal(requests.length,1);
 const other=runtime();other.app.navigator.mediaDevices.enumerateDevices=async()=>{throw Error('unsupported')};await other.app.getScannerStream();assert.equal(other.requests.length,1);
});
test('추천 렌즈를 열지 못하면 원래 동작하던 카메라로 복구한다',async()=>{
 const {app,requests,streams}=runtime(devices,'ultra');const original=app.navigator.mediaDevices.getUserMedia;
 app.navigator.mediaDevices.getUserMedia=async c=>{if(c.video.deviceId?.exact==='wide'){requests.push(c);throw Error('NotReadableError')}return original(c)};
 const stream=await app.getScannerStream();assert.equal(stream.getVideoTracks()[0].getSettings().deviceId,'ultra');assert.equal(streams[0].track.readyState,'ended');
});
test('권한 거절은 반복 요청하지 않고 종료한다',async()=>{
 const {app}=runtime();let count=0;app.navigator.mediaDevices.getUserMedia=async()=>{count++;const e=Error('Denied');e.name='NotAllowedError';throw e};
 await assert.rejects(app.getScannerStream(),/Denied/);assert.equal(count,1);
});
test('카메라 요청 중 닫으면 늦게 도착한 스트림도 종료한다',async()=>{
 const {app,streams}=runtime();const original=app.navigator.mediaDevices.getUserMedia;app.navigator.mediaDevices.getUserMedia=async c=>{const stream=await original(c);app.state.scannerCameraGeneration++;return stream};
 await assert.rejects(app.getScannerStream(),/cancelled/);assert.equal(streams[0].track.readyState,'ended');assert.equal(app.state.scannerStream,undefined);
});
test('초점 설정 메타데이터가 없어도 자동 초점을 요청하고 POI 실패가 초점을 취소하지 않는다',async()=>{
 const {app}=runtime();const {track,stream,calls}=camera('wide','Rear wide');track.getCapabilities=()=>({});
 const original=track.applyConstraints;track.applyConstraints=async c=>{if(c.advanced?.some(x=>x.pointsOfInterest))throw Error('Unsupported point');await original(c)};
 await app.tuneScannerCamera(stream);assert.equal(calls[0].focusMode.exact,'continuous');assert.equal(track.getSettings().focusMode,'continuous');
});
test('basic 초점 제약을 거절하는 브라우저는 advanced 방식으로 재시도한다',async()=>{
 const {app}=runtime();const {track,calls}=camera('wide','Rear wide');const original=track.applyConstraints;
 track.applyConstraints=async c=>{if(c.focusMode)throw Error('OverconstrainedError');await original(c)};
 assert.equal(await app.applyScannerTrackControls(track,{focusMode:'single-shot'}),true);assert.equal(calls[0].advanced[0].focusMode,'single-shot');
});
test('초점 모드를 무시한 경우 성공으로 보고하지 않고 수동 초점 거리 제약을 제거한다',async()=>{
 const {app}=runtime();const {track,calls}=camera('wide','Rear wide');track.getConstraints=()=>({focusDistance:2,advanced:[{focusDistance:2}]});
 track.getSettings=()=>({focusMode:'manual'});track.applyConstraints=async c=>{calls.push(c)};
 await assert.rejects(app.applyScannerTrackControls(track,{focusMode:'continuous'}),/ignored/);
 for(const c of calls){assert.equal(c.focusDistance,undefined);assert.ok(!c.advanced.some(x=>'focusDistance'in x));}
});
test('초점 재요청 후 continuous로 복구하고 종료된 카메라는 다시 튜닝하지 않는다',async()=>{
 const {app,timers}=runtime();const c=camera('wide','Rear wide');app.state.scannerStream=c.stream;
 assert.equal(await app.applyScannerCenterFocus(c.track),true);assert.equal(c.track.getSettings().focusMode,'single-shot');
 await timers[0]();await new Promise(setImmediate);assert.equal(c.track.getSettings().focusMode,'continuous');
 app.scheduleScannerCameraTuning(c.stream);c.track.stop();for(const f of timers.slice(1))await f();assert.equal(c.calls.length,3);
});

function rect(left, top, width, height) {
 return {left, top, width, height, right:left+width, bottom:top+height};
}

test('카메라가 가로 영상을 세로 화면에 맞춰도 네모 칸의 실제 위치만 읽는다', () => {
 const {getScannerGuideCrop} = loadFunctions(mobileSource, ['getScannerGuideCrop']);
 const video = {videoWidth:1600, videoHeight:1200, getBoundingClientRect:()=>rect(0,0,400,600)};
 const guide = {getBoundingClientRect:()=>rect(30,380,220,150)};
 assert.deepEqual({...getScannerGuideCrop(video,guide)}, {x:460,y:760,width:440,height:300});
 guide.getBoundingClientRect = () => rect(30,580,220,100);
 assert.deepEqual({...getScannerGuideCrop(video,guide)}, {x:460,y:1160,width:440,height:40});
 guide.getBoundingClientRect = () => rect(30,601,220,100);
 assert.equal(getScannerGuideCrop(video,guide),null);
});

test('세로 카메라를 가로로 표시할 때도 바뀐 네모 칸 위치를 적용한다', () => {
 const {getScannerGuideCrop} = loadFunctions(mobileSource, ['getScannerGuideCrop']);
 const video = {videoWidth:600, videoHeight:1000, getBoundingClientRect:()=>rect(10,30,600,400)};
 const guide = {getBoundingClientRect:()=>rect(90,100,400,200)};
 assert.deepEqual({...getScannerGuideCrop(video,guide)}, {x:80,y:370,width:400,height:200});
});

function qrDetectionRuntime({nativeCodes, jsCode} = {}) {
 const draws=[], scans=[];
 const state={scannerTimer:null,scannerCanvas:{width:0,height:0},scannerCanvasContext:{
  drawImage:(_video,...args)=>draws.push(args),getImageData:()=>({data:[]})
 }};
 let onFrame;
 const detector=nativeCodes ? {
  async detect(canvas) {
   assert.equal(canvas,state.scannerCanvas);
   return nativeCodes;
  }
 } : null;
 const video={videoWidth:1200,videoHeight:800,srcObject:{},readyState:2,getBoundingClientRect:()=>rect(0,0,400,400)};
 const app=loadFunctions(mobileSource,[
  'startBarcodeDetection','getScannerGuideCrop','drawScannerGuideFrame','isQrInsideScannerFrame'
 ],{
  state, document:{hidden:false}, HTMLMediaElement:{HAVE_CURRENT_DATA:2}, performance:{now:()=>0},
  elements:{scannerScreen:{hidden:false},scannerVideo:video,scannerFocusButton:{getBoundingClientRect:()=>rect(50,50,200,200)}},
  window:{jsQR:jsCode ? ()=>jsCode : undefined, setInterval(callback){onFrame=callback;return 1;}},
  createBarcodeDetector:()=>detector,detectBarcodeWithTimeout:(reader,canvas)=>reader.detect(canvas),
  pauseScannerDetection(){state.scannerTimer=null;},resetScannerCanvas(){assert.fail('unexpected canvas reset');},
  BARCODE_DETECT_INTERVAL_MS:210,JSQR_DETECT_INTERVAL_MS:220,JSQR_DETAIL_MAX_EDGE:960,JSQR_FAST_MAX_EDGE:640,
  JSQR_DETAIL_SCAN_INTERVAL:6,JSQR_TRANSIENT_ERROR_NOTICE_LIMIT:3,JSQR_NATIVE_FALLBACK_INTERVAL:3,
  SLOW_NATIVE_DETECT_MS:190,SLOW_NATIVE_DETECT_LIMIT:3,handleQrValue:value=>scans.push(value)
 });
 return {app,draws,scans,frame:()=>onFrame()};
}

const within=[{x:20,y:20},{x:350,y:20},{x:20,y:350},{x:350,y:350}];
const clipped=[within[0],{x:400,y:20},within[2],within[3]];

test('기본 카메라 인식은 네모 칸의 영상만 전달하고 경계에 걸친 QR을 등록하지 않는다', async () => {
 const {app,draws,scans,frame}=qrDetectionRuntime({nativeCodes:[
  {rawValue:'OUTSIDE',cornerPoints:clipped}, {rawValue:'INSIDE',cornerPoints:within}
 ]});
 app.startBarcodeDetection();
 await frame();
 assert.deepEqual(draws,[[300,100,400,400,0,0,400,400]]);
 assert.deepEqual(scans,['INSIDE']);
});

test('보조 카메라 인식 결과도 QR의 네 모서리가 모두 칸 안에 있어야 등록한다', async () => {
 const location = {topLeftCorner:within[0],topRightCorner:clipped[1],bottomLeftCorner:within[2],bottomRightCorner:within[3]};
 const {app,draws,scans,frame}=qrDetectionRuntime({jsCode:{data:'CODE',location}});
 app.startBarcodeDetection();
 await frame();
 assert.deepEqual(scans,[]);
 assert.deepEqual(draws[0],[300,100,400,400,0,0,400,400]);
 location.topRightCorner=within[1];
 await frame();
 assert.deepEqual(scans,['CODE']);
});
