import os, tempfile, json, re, wave
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
 for mock in [False,True]:
  p=b.new_page(viewport={'width':1280,'height':780});p.set_default_timeout(4500)
  if mock:
   p.add_init_script("""window.jobs=[];window.nuniAI={request:async(action,id,prompt,audio)=>{
    window.jobs.push({action,id,audio:!!audio})
    const key=JSON.parse(prompt.split('형식 ')[1].split('\\n')[0]).key
    return JSON.stringify({key,theme:'첫눈',speaker:'관찰자',direction:'잔잔하게',stanzas:['설렘','여운'],rows:[{id:1,end:'join',after:'작은',emphasis:'눈이',note:'천천히'},{id:2,end:'short'},{id:3,end:'long'}]})}}""")
  p.on('pageerror',lambda e:print('error',e))
  p.on('dialog',lambda d:d.accept())
  p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
  p.get_by_role('button',name='＋ 새 작품',exact=True).click()
  click=lambda label:p.get_by_text(label,exact=True).first.click()
  body='작은 눈이\n동네에 내린다.\n\n조용히 쌓인다.'
  p.locator('.body').fill(body);click('다음 · 작품 분석 →');click('작품 분석·낭송 가이드')
  assert p.get_by_label('1행 끝 호흡').input_value()=='join'
  if mock:
   p.locator('dialog[open] select').first.select_option('grok');click('Grok 분석 요청')
   p.get_by_text('분석을 불러왔습니다.',exact=False).first.wait_for()
   assert p.evaluate('window.jobs')==[{'action':'guide','id':'grok','audio':False}]
   p.get_by_label('2행 끝 호흡').select_option('long');click('Grok 분석 요청')
   assert p.get_by_label('2행 끝 호흡').input_value()=='long'
  else:
   click('요청문 보기')
   raw=p.get_by_label('낭송 분석 요청문').input_value()
   key=re.search(r'"key":"([^"]+)"',raw).group(1)
   result=dict(key=key,theme='첫눈',speaker='관찰자',direction='잔잔하게',stanzas=['설렘','여운'],rows=[dict(id=1,end='join',after='작은',emphasis='눈이',note='천천히'),dict(id=2,end='short'),dict(id=3,end='long')])
   p.get_by_label('낭송 분석 응답').fill(json.dumps(result));click('분석 결과 불러오기')
  click('적용 후 낭송 녹음으로')
  assert p.locator('article mark').inner_text()=='눈이'
  assert p.locator('article .breath').count()==1
  click('이어 보기')
  assert p.locator('article .toNext').count()==1
  y=p.locator('article .readLine').evaluate_all('(els)=>els.map(e=>e.getBoundingClientRect().top)')
  assert abs(y[0]-y[1])<3 and y[2]>y[1],y
  click('● 녹음 시작');p.get_by_text('■ 녹음 완료').wait_for()
  p.wait_for_timeout(520);click('호흡·강조');assert p.locator('article .lineNote').count()==0
  click('원문만');assert p.locator('article mark').count()==0
  p.wait_for_timeout(750);click('전체 가이드');p.wait_for_timeout(450)
  click('■ 녹음 완료')
  p.get_by_text('테이크 1').wait_for()
  with p.expect_download() as dl:click('음성 저장 ↓')
  dl.value.save_as(tmp+'/read.wav')
  with wave.open(tmp+'/read.wav') as w:assert w.getnframes()/w.getframerate()>1.5
  with p.expect_download() as dl:click('작품 백업 ↓')
  dl.value.save_as(tmp+'/p.json')
  data=json.loads(Path(tmp+'/p.json').read_text())
  assert data['body']==body and data['guide']['rows'][0]['note']=='천천히'
  assert [c['text'] for c in data['takes'][0]['cues']]==[s for s in body.splitlines() if s]
  click('＋ 새 작품');p.locator('input[accept=".json"]').set_input_files(tmp+'/p.json')
  p.locator('.advance').click();p.get_by_text('가이드 검토·수정').wait_for();p.locator('.workflowBar button').first.click();p.locator('.body').fill('바뀐 원문')
  click('다음 · 작품 분석 →');click('다음 · 낭송 녹음 →');assert p.locator('article').inner_text()=='바뀐 원문'
  print('GUIDE PASS', 'mock' if mock else 'manual')
  p.close()
 b.close()
