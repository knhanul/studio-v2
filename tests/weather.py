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
 screen=p.locator('.tlMonitor canvas.weatherLayer')
 expect(screen).to_have_attribute('data-kind','petals')
 box=p.get_by_role('dialog',name='환경 효과')
 launch=lambda:p.get_by_role('button',name='환경 효과',exact=True).click()
 click=lambda x:box.get_by_text(x,exact=True).first.click()
 launch()
 click('일시정지')
 box.get_by_label('환경 효과 미리보기 위치').fill('1550')
 if os.getenv('SHOT15'):p.screenshot(path=os.environ['SHOT15'])
 for w,h in [(1024,680),(1280,720),(1920,1080)]:
  p.set_viewport_size({'width':w,'height':h})
  assert p.evaluate("""[...document.querySelector('.weatherBox[open]').querySelectorAll('.weatherFoot button,.weatherHead button,.weatherChoices button,.weatherStage')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.height>0})""")
 for key,name in [('sun','햇살'),('rain','비'),('fog','안개'),('dust','빛 입자'),('stars','별빛'),('snow','눈'),('leaves','낙엽'),('petals','꽃잎')]:
  click(name)
  layer=box.locator('canvas')
  expect(layer).to_have_attribute('data-kind',key)
  assert layer.evaluate("e=>e.getContext('2d').getImageData(0,0,e.width,e.height).data.some((v,i)=>i%4===3&&v>5)")
 click('비');click('취소')
 expect(screen).to_have_attribute('data-kind','petals')
 launch();click('안개')
 box.get_by_label('밀도').fill('75')
 click('모든 장면에 복사')
 box.get_by_label('효과 장면').select_option('1')
 click('없음');click('환경 효과 적용')
 expect(screen).to_have_attribute('data-kind','fog')
 with p.expect_download() as dl:p.get_by_text('작품 백업 ↓',exact=True).click()
 dl.value.save_as(tmp+'/test.json')
 t=json.loads(Path(tmp+'/test.json').read_text())['takes'][0]
 assert len(t['mix']['weather'])==3
 assert all(v['kind']=='fog' and v['density']==75 for v in t['mix']['weather'].values())
 for k in ['transitions','cuts']:assert t['mix'][k]==original['mix'][k]
 assert t['cues']==original['cues'] and t['data']==original['data']
 p.get_by_label('낭송 재생 위치').fill('3500')
 expect(p.locator('.joinLayer .weatherLayer')).to_have_attribute('data-kind','fog')
 p.get_by_label('낭송 재생 위치').fill('4500')
 expect(screen).to_have_count(0)
 assert not errors,errors
 b.close()
 print('weather PASS')
