import os,sys,json,subprocess,tempfile,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
server=None
try:
 if len(sys.argv)>1:
  server=subprocess.Popen([sys.executable,'engine/studio.py'],env=dict(os.environ,NUNI_NO_BROWSER='1'))
  time.sleep(.7)
 with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
  b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
  p=b.new_page();p.set_default_timeout(5000)
  p.on('pageerror',lambda e:print('error',e))
  p.on('console',lambda m:print(m.text[:180]) if m.type=='error' else None)
  p.on('dialog',lambda d:d.accept())
  click=lambda label:p.get_by_text(label,exact=True).first.click()
  f=tmp+'/mic.wav'
  subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i',"sine=frequency=540:duration=4","-af","volume=enable='between(t,1.0,3.0)':volume=0",'-ar','48000',f],check=True)
  p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
  p.get_by_role('button',name='＋ 새 작품',exact=True).click()
  p.locator('.body').fill('작은 눈이 내려…\n아침이 환해진다.')
  p.locator('input[accept="audio/*"]').set_input_files(f)
  click('자막 맞추기 →');click('자동 자막 맞추기');click('파형으로 추정')
  p.locator('.result').first.wait_for()
  assert p.locator('.result').count()==2
  click('자막에 적용')
  inputs=p.locator('.scroll input')
  assert float(inputs.nth(2).input_value())<1.1 and float(inputs.nth(4).input_value())>2.9
  click('이전 자막 복원');assert inputs.nth(1).input_value()==''
  click('자동 자막 맞추기')
  file=Path(tmp+'/words.json')
  file.write_text(json.dumps({'words':[dict(word='작은 눈이 내려',start=.1,end=1,probability=.9),dict(word='아침이 환해진다',start=3,end=3.9,probability=.8)]}))
  p.locator('dialog input[type=file]').set_input_files(file)
  p.locator('.result').first.wait_for()
  p.locator('.result').first.locator('button').first.click()
  click('자막에 적용')
  with p.expect_download() as dl:click('SRT 저장 ↓')
  dl.value.save_as(tmp+'/out.srt');text=Path(tmp+'/out.srt').read_text()
  assert '작은 눈이 내려…' in text and '00:00:03,000' in text
  print('Standalone PASS')
  click('자동 자막 맞추기')
  p.locator('.assist summary').click()
  import re
  for ai in ('gemini','grok'):
   p.locator('.assist select').first.select_option(ai)
   key=re.search(r'"key":"([^"]+)"',p.locator('.assist textarea').first.input_value()).group(1)
   rows=[{'id':1,'start':0.2,'end':1},{'id':2,'start':3,'end':3.9}] if ai=='gemini' else [{'id':1,'first':1,'last':1},{'id':2,'first':2,'last':2}]
   p.locator('.assist textarea').last.fill(json.dumps({'key':key,'rows':rows}))
   click('응답 검증')
   p.get_by_text('검증 완료',exact=False).first.wait_for()
   assert p.locator('.result').count()==2
  click('자막에 적용')
  print('Manual AI PASS')
  if server:
   p.goto('http://127.0.0.1:18763/')
   p.get_by_role('button',name='＋ 새 작품',exact=True).click()
   p.locator('.body').fill('사랑하는 우리 가족\n오늘도 행복하세요\n하나 둘 셋 넷 다섯\n서울에서 부산까지\n우리나라 대한민국\n한국어 시간입니다\n안녕하세요\n감사합니다')
   p.locator('input[accept="audio/*"]').set_input_files(sys.argv[1])
   click('자막 맞추기 →');click('자동 자막 맞추기');click('한국어 음성인식')
   p.locator('.result').first.wait_for(timeout=35000)
   print(p.locator('.results').inner_text()[:450])
   click('빈 구간만 파형으로 추정');p.get_by_text('빈 구간 추정',exact=True).first.wait_for();print('estimates',p.get_by_text('빈 구간 추정',exact=True).count())
   click('자막에 적용')
   assert inputs.nth(1).input_value()!=''
   print('Live Python ASR PASS')
  b.close()
finally:
 if server: server.terminate();server.wait()
