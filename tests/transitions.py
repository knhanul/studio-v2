from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,tempfile,json
with sync_playwright() as pl,tempfile.TemporaryDirectory() as d:
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1366,'height':768})
 p.set_default_timeout(5000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda e:e.accept())
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 file=Path('examples/NUNI-Studio-v2-0.20.0-demo.nuni.json')
 original=json.loads(file.read_text())
 p.locator('input[accept=".json"]').set_input_files(str(file))
 p.locator('nav button').nth(7).click()
 seek=p.get_by_label('낭송 재생 위치')
 seek.fill('3500')
 expect(p.locator('.joinLayer')).to_have_css('opacity','0.5')
 expect(p.locator('.tlText')).to_contain_text('노을')
 seek.fill('4500')
 expect(p.locator('.joinLayer')).to_have_count(0)
 click=lambda x:p.get_by_text(x,exact=True).first.click()
 click('장면 전환')
 dialog=p.locator('.joinWindow')
 if os.getenv('SHOT14'):p.screenshot(path=os.environ['SHOT14'])
 for w,h in [(1280,720),(1024,680),(1920,1080)]:
  p.set_viewport_size({'width':w,'height':h})
  assert dialog.evaluate("e=>e.getBoundingClientRect().bottom<=innerHeight && e.scrollWidth<=e.clientWidth+1")
 click('모두 초기화')
 dialog.get_by_text('취소',exact=True).click()
 click('장면 전환')
 expect(p.get_by_label('S02 전환')).to_have_value('fade')
 p.get_by_label('일괄 전환').select_option('wipeleft')
 p.get_by_label('일괄 길이').fill('700')
 click('목록에 일괄 지정')
 expect(p.get_by_label('S03 전환')).to_have_value('wipeleft')
 p.get_by_label('S04 전환').select_option('fadewhite')
 p.get_by_label('끝 페이드 아웃').fill('3000')
 p.get_by_label('S02 적용 후 재생').click()
 expect(p.get_by_text("Ⅱ 일시정지",exact=True)).to_be_visible()
 assert p.locator(".timeline audio").first.evaluate("e=>e.currentTime")>=2.39
 click('Ⅱ 일시정지')
 seek.fill('3350')
 expect(p.locator('.joinLayer')).to_have_count(1)
 with p.expect_download() as dl:click('작품 백업 ↓')
 dl.value.save_as(d+'/backup.json')
 t=json.loads(Path(d+'/backup.json').read_text())['takes'][0]
 for key in ['seconds','cues','data','board']:assert t[key]==original['takes'][0][key]
 assert t['mix']['cuts']==original['takes'][0]['mix']['cuts']
 assert t['mix']['transitions']['outro']==3000
 assert not errors,errors
 b.close()
 print('transitions PASS')
