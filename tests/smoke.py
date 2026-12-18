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
 click('다음 · 작품 분석 →');click('다음 · 낭송 녹음 →');click('● 녹음 시작')
 p.get_by_text('■ 녹음 완료').wait_for()
 p.wait_for_timeout(3450);click('■ 녹음 완료')
 save('음성 저장 ↓','record.wav')
 with wave.open(tmp+'/record.wav') as w:
  sr=w.getframerate();print('wav',w.getnframes()/sr);assert w.getnframes()>3*sr
  import array
  s=array.array('h',w.readframes(w.getnframes()))
  assert max(s)>100 and max(s[sr:2*sr])<100 and max(s[3*sr:])>100
 click('자막 맞추기 →');click('▶')
 for delay in [80,400,2100]:
  p.wait_for_timeout(delay);p.keyboard.press('m')
 save('SRT 저장 ↓','test.srt')
 print(Path(tmp+'/test.srt').read_text())
 save('작품 백업 ↓','backup.json')
 p.get_by_text('자동 저장됨').wait_for();p.reload();click('이어하기 · 자막 맞추기 →')
 assert p.locator('.scroll input').nth(1).input_value()
 click('＋ 새 작품');p.locator('header input[accept=".json"]').set_input_files(tmp+'/backup.json')
 p.get_by_text('테이크 1').wait_for()
 p.locator('input[accept="audio/*"]').set_input_files(f)
 p.get_by_text('테이크 2').wait_for()
 click('자막 맞추기 →');assert not p.locator('.scroll input').nth(1).input_value()
 print('PASS')
 b.close()
