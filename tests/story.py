from playwright.sync_api import sync_playwright
from pathlib import Path
import os,tempfile,subprocess,json,re,base64
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 f=tmp+'/mic.wav'
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i',"sine=frequency=540:duration=18","-af","volume=enable='between(t,4,6)+between(t,10,12)':volume=0",'-ar','44100',f],check=True)
 for mock in [False,True]:
  p=b.new_page(viewport={'width':1280,'height':850});p.set_default_timeout(5000)
  if mock:
   p.add_init_script("""window.requests=[];window.nuniAI={request:async(action,id,prompt,audio)=>{
    window.requests.push([action,id,!!audio,prompt.includes('base64')])
    const key=JSON.parse(prompt.split('형식 ')[1].split('\\n')[0]).key
    return JSON.stringify({key,scenes:[0,11000].map((startMs,i)=>({startMs,kind:i?'video':'image',title:'달빛 '+i,visual:'마을 위 푸른 밤',motion:'천천히 이동',mood:'고요'}))})}}""")
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('dialog',lambda d:d.accept())
  p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
  p.get_by_role('button',name='＋ 새 작품',exact=True).click()
  click=lambda label:p.get_by_text(label,exact=True).first.click()
  def save(btn,name):
   with p.expect_download() as dl:click(btn)
   dl.value.save_as(tmp+'/'+name)
   return json.loads(Path(tmp+'/'+name).read_text())
  body='겨울 길에\n달이 떴다.\n\n바다로 간다.'
  p.locator('.title').fill('달빛');p.locator('.body').fill(body)
  click('작품 분석 · 선택');click('작품 분석·낭송 가이드');click('적용 후 낭송 녹음으로')
  p.locator('input[accept="audio/*"]').set_input_files(f)
  click('자막 맞추기 →')
  for e,v in zip(p.locator('.scroll input[type=number]').all(),[0,4,6,10,12,16]):e.fill(str(v))
  click('스토리보드 →')
  if mock:
   click('화풍 갤러리');click('한국 민화');click('생동감');click('화풍 적용')
  click('로컬 초안 만들기')
  assert p.locator('.shotList button').count()==2
  assert p.locator('.quiet button').count()==2
  p.locator('.quiet button').first.click();click('여기서 분할')
  assert p.locator('.shotList button').count()==3
  p.get_by_label('장면 시작 초').fill('4.72');p.get_by_label('장면 시작 초').press('Enter')
  assert p.get_by_label('장면 시작 초').input_value()=='4.72'
  click('앞 장면과 합치기');assert p.locator('.shotList button').count()==2
  click('AI 장면 구성')
  if mock:
   assert '한국 민화' in p.get_by_label('장면 요청문').input_value()
   click('Gemini에 장면 요청')
   assert p.evaluate('window.requests')==[['board','gemini',False,False]]
  else:
   req=p.get_by_label('장면 요청문').input_value()
   key=re.search(r'"key":"([^"]+)"',req).group(1)
   assert 'data:audio' not in req and '달빛' in req
   scene=dict(startMs=0,kind='image',title='마을',visual='고요한 겨울 마을',motion='고정',mood='차분')
   p.get_by_label('장면 응답').fill(json.dumps(dict(key=key,scenes=[scene,{**scene,'startMs':11000,'kind':'video','title':'바다'}])))
   click('장면 검증')
  click('제안 적용');p.locator('.shotList button').last.click()
  assert p.get_by_label('미디어 유형').input_value()=='video'
  click('전환 전후 듣기');p.wait_for_timeout(125);assert 9.5<=p.locator('.story audio').evaluate('el=>el.currentTime')<11
  click('▶ 장면 듣기');p.wait_for_timeout(150)
  assert p.locator('.story audio').evaluate('el=>el.currentTime')>=11
  p.locator('.story .play').click()
  click('전체 장면 확정');data=save('장면표 저장 ↓','out.json')
  assert sum(x['durationMs'] for x in data['scenes'])==18000
  assert data['scenes'][0]['endMs']==11000 and len(data['scenes'][0]['captions'])==2
  assert 'base64' not in json.dumps(data)
  cut=save('작품 백업 ↓','backup.json')
  assert base64.b64decode(cut['takes'][0]['data'].split(',')[1])==Path(f).read_bytes()
  click('다른 작품');click('＋ 새 작품');p.locator('input[accept=".json"]').set_input_files(tmp+'/backup.json')
  p.get_by_text('테이크 1').wait_for();p.locator('nav button').nth(5).click()
  p.get_by_text('확정됨',exact=True).wait_for()
  p.locator('nav button').nth(6).click()
  if mock:assert '한국 민화' in p.get_by_label('생성 요청문').input_value()
  assert p.locator('.jobList button').count()==4
  def fixture(name,args,mime):
   path=tmp+'/'+name
   subprocess.run(['ffmpeg','-y','-loglevel','error','-f','lavfi','-i','color=s=320x180:d=1','-threads','1',*args,path],check=True)
   return 'data:'+mime+';base64,'+base64.b64encode(Path(path).read_bytes()).decode()
  png=fixture('a.png',['-frames:v','1'],'image/png')
  def upload():
   p.locator('.toolGroup input[type=file]').set_input_files(tmp+'/a.png')
   p.get_by_text('등록했습니다. 작품 백업',exact=False).wait_for()
  if mock:
   video=fixture('a.webm',['-c:v','libvpx'],'video/webm')
   wav='data:audio/wav;base64,'+base64.b64encode(Path(f).read_bytes()).decode()
   p.evaluate("""files=>{window.calls=[];window.nuniAI.request=async(action,id,prompt,ref)=>{window.calls.push([action,id,ref===files.image]);return files[action]}}""",dict(image=png,video=video,music=wav))
   p.get_by_label('이미지 AI').select_option('grok')
   click('미등록 작업 순서대로 요청')
   p.get_by_text('보관함 4',exact=True).wait_for()
   assert p.evaluate('window.calls')==[['image','grok',False]]*2+[['video','gemini',True],['music','gemini',False]]
   p.locator('.jobList button').nth(1).click();upload()
   p.locator('.jobList .review').wait_for()
   report=save('작업표 저장 ↓','manifest.json')
   assert report['jobs'][2]['state']=='review' and 'base64' not in json.dumps(report)
   p.locator('.jobList button').nth(2).click();click('이 결과 유지')
   assert p.locator('.jobList .ready').count()==4
   click('보관함 5');assert p.locator('.archived').count()==5;p.locator('.mediaArchive').get_by_text('닫기',exact=True).click()
  else:
   upload()
   assert p.locator('.screen img').evaluate('el=>el.naturalWidth')==320
  data=save('작품 백업 ↓','media.json')
  assert len(data['takes'][0]['media']['assets'])==(5 if mock else 1)
  click('다른 작품');click('＋ 새 작품');p.locator('input[accept=".json"]').set_input_files(tmp+'/media.json')
  p.get_by_text('테이크 1').wait_for();p.locator('nav button').nth(6).click()
  p.locator('.jobList .ready').first.wait_for()
  assert p.locator('.jobList .ready').count()==(4 if mock else 1)
  print('MEDIA PASS',mock,flush=True)
  def until(expr):
   for _ in range(100):
    if p.evaluate(expr):return
    p.wait_for_timeout(45)
   raise AssertionError(expr)
  p.locator('nav button').nth(7).click()
  assert p.locator('.tlText').inner_text()=='겨울 길에'
  assert p.locator('.tlStage').evaluate('e=>Math.abs(e.offsetWidth/e.offsetHeight-16/9)<.02')
  p.get_by_label('사진 효과').select_option('in')
  p.locator('.tlTools select').nth(1).select_option('top')
  p.locator('.tlCues button').nth(1).click()
  assert p.locator('.tlText.top').inner_text()=='달이 떴다.'
  assert p.locator('.tlStage img').evaluate('el=>el.style.transform')!='scale(1)'
  p.get_by_label('사진 효과').select_option('spiralIn')
  p.get_by_label('빛과 초점').select_option('focus')
  p.get_by_label('속도 변화').select_option('smooth')
  p.get_by_label('효과 강도').fill('75')
  assert 'rotate' in p.locator('.tlStage img').evaluate('e=>e.style.transform')
  assert 'blur' in p.locator('.tlStage img').evaluate('e=>e.style.filter')
  click('효과 초기화')
  assert p.get_by_label('사진 효과').input_value()=='still'
  p.get_by_label('사진 효과').select_option('in')
  p.get_by_label('다음 장면').click()
  click('+0.1초')
  assert p.get_by_label('낭송 재생 위치').input_value()=='11100'
  if mock:
   until("document.querySelector('.tlStage video')?.playbackRate===0.5")
   p.get_by_label('영상 길이').select_option('loop')
   p.get_by_label('음량',exact=True).fill('25')
  else: assert p.locator('.tlBlank').count()==1
  p.get_by_label('낭송 재생 위치').fill('10700')
  assert p.locator('.tlStage img').count()==1
  click('▶ 재생')
  until("document.querySelector('.timeline audio').currentTime>12.35")
  assert p.locator('.tlText.top').inner_text()=='바다로 간다.'
  if mock:
   assert p.locator('.timeline audio').last.evaluate('a=>!a.paused && a.volume===0.25 && Math.abs(a.currentTime-document.querySelector(".timeline audio").currentTime)<0.25')
   assert p.locator('.tlStage video').evaluate('v=>v.muted && !v.paused && v.loop')
  click('Ⅱ 일시정지')
  p.wait_for_timeout(100)
  assert p.locator('.timeline audio').last.evaluate('a=>a.paused')
  p.get_by_label('낭송 재생 위치').fill('17700')
  click('▶ 재생')
  until("document.querySelector('.timeline audio').ended")
  until("document.querySelector('.tlControls output').textContent.startsWith('00:18.000')")
  assert p.locator('.timeline audio').last.evaluate('a=>a.paused')
  final=save('작품 백업 ↓','mix.json')
  for k in ['data','cues','seconds','board']:assert final['takes'][0][k]==data['takes'][0][k]
  click('다른 작품');click('＋ 새 작품');p.locator('input[accept=".json"]').set_input_files(tmp+'/mix.json')
  p.get_by_text('테이크 1').wait_for();p.locator('nav button').nth(7).click()
  p.get_by_label('다음 장면').click()
  assert p.get_by_label('낭송 재생 위치').input_value()=='11100'
  if mock:assert p.get_by_label('영상 길이').input_value()=='loop'
  p.set_viewport_size({'width':390,'height':840})
  assert p.locator('.timeline').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
  p.set_viewport_size({'width':1280,'height':850})
  print('TIMELINE PASS',mock,flush=True)
  p.locator('nav button').nth(8).click()
  if not mock:
   p.get_by_text('출력 전 확인',exact=True).wait_for()
   assert 'S02' in p.locator('.outStatus .alert').inner_text()
  else:
   p.get_by_text('1920 × 1080',exact=False).wait_for()
   output=save('출력용 파일 저장 ↓','movie.render.json')
   assert output['options']==dict(size=1080,captions=True,music=True)
   assert len(output['project']['takes'][0]['media']['assets'])==4
   assert output['project']['takes'][0]['data']==data['takes'][0]['data']
   if os.getenv('TEST_RENDER'):
    subprocess.run(['node','engine/export.mjs',tmp+'/movie.render.json'],check=True,timeout=120)
    streams=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',tmp+'/movie.mp4']))['streams']
    assert streams[0]['nb_frames']=='540' and abs(float(streams[1]['duration'])-18)<.03
   p.locator('.outSizes button').last.click()
   p.get_by_text('3840 × 2160',exact=False).wait_for()
   p.get_by_label('배경음악 포함').uncheck()
   p.get_by_label('자막을 화면에 삽입').uncheck()
   output=save('출력용 파일 저장 ↓','4k.render.json')
   assert output['options']==dict(size=2160,captions=False,music=False)
   p.evaluate("""window.nuniExport={run:(req,cb)=>new Promise(done=>{window.stopJob=done;cb(42,'합성 중')}),cancel:()=>window.stopJob('')}""")
   p.locator('.outSizes button').first.click()
   click('MP4 저장')
   p.get_by_text('42% 합성 중').wait_for()
   assert p.locator('nav button').first.is_disabled()
   click('출력 취소')
   p.get_by_text('출력을 취소했습니다.',exact=False).wait_for()
   assert p.locator('nav button').first.is_enabled()
  print('EXPORT PASS',mock,flush=True)
  p.locator('nav button').nth(4).click();p.locator('.scroll input[type=number]').first.fill('0.2')
  click('스토리보드 →');p.get_by_text('자료 변경 · 검토 필요').wait_for()
  assert p.get_by_text('장면표 저장 ↓').is_disabled()
  assert not errors,errors
  print('STORY PASS',mock)
  p.close()
 b.close()
