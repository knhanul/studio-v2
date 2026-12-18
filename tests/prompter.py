import os,json,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
# Prompter: Space taps each line while recording, and the taps become caption times.
shots=os.getenv('SHOTS')
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 f=tmp+'/mic.wav'
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=frequency=540:duration=30','-af','volume=0.5','-ar','48000',f],check=True)
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+f])
 p=b.new_page(viewport={'width':1366,'height':768});p.set_default_timeout(6000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
 p.add_init_script("localStorage.setItem('nuni-countdown','0')")
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 p.locator('.body').fill('하나의 행\n\n둘째 행\n셋째 행')
 p.locator('.advance').click()
 expect(p.locator('.prompterHint')).to_be_visible()
 p.get_by_text('● 녹음 시작').click();p.get_by_text('■ 녹음 완료').wait_for()
 lines=p.locator('article.prompter .readLine')
 expect(lines).to_have_count(3);expect(lines.nth(0)).to_have_class('readLine readNext')
 p.wait_for_timeout(600);p.keyboard.press('Space')
 expect(lines.nth(0)).to_have_class('readLine readNow');expect(p.locator('.prompterBox b')).to_have_text('1 / 3행 읽는 중')
 p.wait_for_timeout(900);p.keyboard.press('Space')   # wrong tap
 p.keyboard.press('ArrowUp');expect(lines.nth(0)).to_have_class('readLine readNow')
 p.wait_for_timeout(300);p.keyboard.press('Space')   # line 2 at ~1.8 s
 shots and p.screenshot(path=shots+'/p2-prompter.png')
 p.wait_for_timeout(900);p.get_by_role('button',name='다음 행 · Space').click()   # line 3 by mouse
 expect(lines.nth(2)).to_have_class('readLine readNow');expect(lines.nth(0)).to_have_class('readLine readDone')
 p.wait_for_timeout(700);p.keyboard.press('Space')   # closes line 3
 expect(p.get_by_role('button',name='마지막 행 끝 · Space')).to_be_disabled()
 p.keyboard.press('Space')   # extra taps are ignored and never stop the recording
 expect(p.locator('button.record')).to_have_text('■ 녹음 완료')
 p.wait_for_timeout(500);p.get_by_text('■ 녹음 완료').click()
 expect(p.locator('.takeRow')).to_have_count(1)
 expect(p.locator('nav button').nth(4)).to_contain_text('3행')
 with p.expect_download() as dl:p.get_by_text('작품 백업 ↓').click()
 dl.value.save_as(tmp+'/w.json')
 t=json.loads(Path(tmp+'/w.json').read_text())['takes'][0]
 c=[(x['start'],x['end']) for x in t['cues']];print(c,t['seconds'])
 assert all(s is not None and e is not None and s<e for s,e in c)
 assert c[0][1]==c[1][0] and c[1][1]==c[2][0]
 for got,want in zip([c[0][0],c[1][0],c[2][0],c[2][1]],[0.45,1.65,2.55,3.25]):assert abs(got-want)<0.25,(got,want)
 assert t['seconds']>c[2][1]
 # the backup above settles the reminder; captions are timed, so the storyboard opens with a draft
 expect(p.locator('.backupNudge')).to_have_count(0)
 p.locator('.advance').click();expect(p.locator('main')).to_have_attribute('data-step','3')
 expect(p.locator('.invalidCue')).to_have_count(0)
 p.locator('.advance').click();expect(p.locator('main')).to_have_attribute('data-step','4')
 expect(p.locator('.draftNote')).to_be_visible()
 assert p.locator('.shotList > button').count()>=1
 shots and p.screenshot(path=shots+'/p2-storyboard.png')
 assert not errors,errors
 print('PROMPTER PASS')
