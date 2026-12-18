import os,tempfile,sys,subprocess,json
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page();p.set_default_timeout(5000)
 p.add_init_script("""window.calls=[];window.nuniAI={request:async (act,id,p,a)=>{
 window.calls.push([act,id,!!a])
 if(act==='check')return 'MOCK_OK'
 const key=JSON.parse(p.split('형식 ')[1].split('\\n')[0]).key
 return JSON.stringify({key,rows:[a?{id:1,start:0,end:1}:{id:1,first:1,last:1}]})}}""")
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 f=tmp+'/tone.wav'
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=duration=2',f],check=True)
 click=lambda label:p.get_by_text(label,exact=True).first.click()
 click('AI 연결')
 for provider in ['grok','chatgpt','claude','codex','antigravity','gemini']:
  p.locator('dialog[open] select').select_option(provider)
  click('연결 확인');p.get_by_text('MOCK_OK').wait_for()
 click('닫기')
 p.locator('.body').fill('겨울날');p.locator('input[accept="audio/*"]').set_input_files(f)
 click('자막 맞추기 →');click('자동 자막 맞추기')
 p.locator('.assist summary').click()
 click('Gemini에 요청');p.locator('.result').wait_for()
 file=Path(tmp+'/words.json');file.write_text(json.dumps({'words':[dict(word='겨울날',start=.1,end=1,probability=.9)]}))
 p.locator('dialog input[type=file]').set_input_files(file)
 p.get_by_text('원문 대조 ·',exact=False).first.wait_for()
 p.locator('.assist select').first.select_option('grok')
 click('Grok에 요청');p.get_by_text('검증 완료',exact=False).first.wait_for()
 calls=p.evaluate('window.calls')
 assert calls[-2:]==[['ask','gemini',True],['ask','grok',False]],calls
 print('AI UI MOCK PASS',calls)
 b.close()
