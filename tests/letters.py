import os,tempfile,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pl,tempfile.TemporaryDirectory() as tmp:
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1366,'height':768});p.set_default_timeout(6000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 file=Path('examples/NUNI-Studio-v2-0.20.0-demo.nuni.json')
 original=json.loads(file.read_text())['takes'][0]
 p.locator('input[accept=".json"]').set_input_files(str(file))
 p.locator('nav button').nth(7).click()
 p.get_by_label('낭송 재생 위치').fill('1350')
 box=p.locator('.typeBox')
 launch=lambda:p.get_by_role('button',name='자막 디자인',exact=True).click()
 click=lambda x:box.get_by_text(x,exact=True).first.click()
 launch()
 click('일시정지')
 box.get_by_label('자막 미리보기 위치').fill('1450')
 expect(box.locator('.tlText')).to_contain_text('물안개')
 if os.getenv('SHOT16'):p.screenshot(path=os.environ['SHOT16'])
 for w,h in [(1024,680),(1280,720),(1920,1080)]:
  p.set_viewport_size({'width':w,'height':h})
  assert p.evaluate("""[...document.querySelectorAll('.typeBox .weatherFoot button,.typeBox .weatherHead button,.typeLooks button,.typeBox .weatherStage')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.height>0})""")
  assert box.locator('.typeTools').evaluate('e=>e.scrollHeight-e.clientHeight')==0
 click('동화')
 click('취소')
 expect(p.locator('.tlMonitor .tlText')).to_have_css('color','rgb(255, 247, 223)')
 launch()
 click('동화')
 box.get_by_label('효과 시간').fill('750')
 box.get_by_label('위치',exact=True).select_option('top')
 click('자막 디자인 적용')
 screen=p.locator('.tlMonitor .tlText.top')
 expect(screen).to_have_css('color','rgb(255, 237, 153)')
 p.get_by_label('낭송 재생 위치').fill('375')
 expect(screen).to_have_css('opacity','0.5')
 with p.expect_download() as dl:p.get_by_text('작품 백업 ↓',exact=True).click()
 dl.value.save_as(tmp+'/test.json')
 t=json.loads(Path(tmp+'/test.json').read_text())['takes'][0]
 assert t['mix']['lettering']['duration']==750
 for k in ['transitions','weather','cuts']:assert t['mix'][k]==original['mix'][k]
 assert t['cues']==original['cues'] and t['data']==original['data']
 p.locator('input[accept=".json"]').set_input_files(tmp+'/test.json')
 p.locator('nav button').nth(7).click()
 launch()
 expect(box.get_by_label('효과 시간')).to_have_value('750')
 assert not errors,errors
 b.close()
 print('letters PASS')
