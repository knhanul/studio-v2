import os
from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess,tempfile,wave,json
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 f=tmp+'/mic.wav'
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i',"sine=frequency=540:duration=4","-af","volume=enable='between(t,0.45,2.6)':volume=0",'-ar','48000',f],check=True)
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+f])
 p=b.new_page();p.set_default_timeout(5000)
 p.on('pageerror',lambda e:print('error',e))
 p.on('console',lambda m:print(m.text[:150]) if m.type=='error' else None)
 p.on('dialog',lambda d:(print(d.message),d.accept()))
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 click=lambda label:p.get_by_text(label,exact=True).first.click()
 def save(label,path):
  with p.expect_download() as dl:click(label)
  dl.value.save_as(tmp+'/'+path)
 p.locator('.title').fill('겨울 산책')
 p.locator('.body').fill('작은 눈이 내려\n\n아침이 환해진다')
 p.locator('input[accept="audio/*"]').set_input_files(f)
 click('자막 맞추기 →')
 for x,v in zip(p.locator('.scroll input[type=number]').all(),['0','1','2','4']):x.fill(v)
 click('음성 편집 →')
 def select(left,right,i=0):
  box=p.locator('.scope').nth(i).bounding_box()
  x,y=box['x'],box['y']+20
  p.mouse.move(x+box['width']*left,y);p.mouse.down();p.mouse.move(x+box['width']*right,y,steps=5);p.mouse.up()
 select(.1,.3)
 click('선택 확대');click('전체 보기')
 click('● 부분 재녹음');p.get_by_text('■ 부분 녹음 완료').wait_for()
 p.wait_for_timeout(1450);click('■ 부분 녹음 완료')
 p.locator('.scope').nth(1).wait_for()
 select(.05,.8,1)
 click('▶ 편집 전');p.wait_for_timeout(125);click('▶ 편집 후');p.wait_for_timeout(200)
 click('새 테이크로 적용')
 p.get_by_text('편집 2 · 교체.wav',exact=True).wait_for()
 click('↶ 실행 취소');p.get_by_text('mic.wav',exact=True).wait_for();click('↷ 다시 실행')
 p.get_by_text('편집 2 · 교체.wav',exact=True).wait_for()
 save('작품 백업 ↓','edited.json')
 data=json.loads(Path(tmp+'/edited.json').read_text())
 t=data['takes'][1];print(t['seconds'],t['cues'])
 assert t['parent']==0 and t['seconds']>4 and t['cues'][0]['review'] and abs(t['cues'][1]['end']-t['seconds'])<.003
 import base64;assert base64.b64decode(data['takes'][0]['data'].split(',')[1])==Path(f).read_bytes()
 click('↶ 실행 취소');select(.25,.5);click('삭제');click('새 테이크로 적용')
 p.get_by_text('편집 3 · 삭제.wav',exact=True).wait_for()
 select(.1,.4);click('무음');click('새 테이크로 적용')
 p.get_by_text('편집 4 · 무음.wav',exact=True).wait_for()
 p.locator('nav button').nth(2).click();save('음성 저장 ↓','edited.wav')
 with wave.open(tmp+'/edited.wav') as w:
  sr=w.getframerate();dur=w.getnframes()/sr;print('cut/mute seconds',dur);assert abs(dur-3)<.02
  w.setpos(int(sr*.35));assert not any(w.readframes(int(sr*.4)))
 p.locator('input[type=file]').first.set_input_files(tmp+'/edited.json')
 p.get_by_text('테이크 2',exact=True).wait_for()
 click('음성 편집 →');click('↶ 실행 취소');p.get_by_text('mic.wav',exact=True).wait_for()
 print('EDITOR PASS')
 b.close()
