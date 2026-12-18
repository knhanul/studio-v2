import os,json,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pl,tempfile.TemporaryDirectory() as tmp:
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1366,'height':768})
 errors=[]
 p.on('dialog',lambda d:d.accept())
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.set_default_timeout(8000)
 p.add_init_script("""window.nuniAI={request:async(...args)=>{
 window.sent=args;const key=JSON.parse(args[2].split('형식 ')[1].split('\\n')[0]).key
 return JSON.stringify({key,scenes:[1,2,3,4].map(i=>({id:'S0'+i,ambient:'rain',bed:'piano',level:55,amount:14}))})}}""")
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 file=Path('examples/NUNI-Studio-v2-0.20.0-sound.nuni.json')
 p.locator('input[accept=".json"]').set_input_files(str(file))
 p.locator('nav button').nth(7).click()
 launch=lambda:p.get_by_role('button',name='음향 연출',exact=True).click()
 box=p.locator('.soundBox')
 click=lambda x:box.get_by_text(x,exact=True).first.click()
 launch()
 expect(box.get_by_text('음향 적용')).to_be_enabled()
 if os.getenv('SHOT18'):p.screenshot(path=os.environ['SHOT18'])
 for w,h in [(1024,680),(1280,720),(1920,1080)]:
  p.set_viewport_size({'width':w,'height':h})
  print(w,box.locator('.soundColumn').evaluate_all('els=>els.map(e=>e.scrollHeight-e.clientHeight)'))
  assert p.evaluate("""[...document.querySelectorAll('.soundBar button,.soundActions button,.soundPlay button,.soundColumn button')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.height>0})""")
 click('로컬 추천')
 click('Gemini에 추천 요청')
 expect(box.get_by_label('장면 환경음')).to_have_value('rain')
 assert p.evaluate('sent[0]==="sound"&&sent.length===3&&!sent[2].includes("base64")')
 box.locator('.soundList button').nth(1).click()
 box.get_by_label('장면 음악').select_option('pad')
 box.get_by_label('낭송 중 감쇠').fill('80')
 click('S02부터 듣기')
 p.wait_for_function("()=>document.querySelector('.soundPlay audio').currentTime>3.05")
 click('음향 적용')
 p.wait_for_function("()=>document.querySelector('.timeline audio').readyState>1")
 with p.expect_download() as dl:p.get_by_text('작품 백업 ↓',exact=True).click()
 dl.value.save_as(tmp+'/result.json')
 t=json.loads(Path(tmp+'/result.json').read_text())['takes'][0]
 original=json.loads(file.read_text())['takes'][0]
 assert t['data']==original['data'] and t['cues']==original['cues']
 s=t['mix']['sound']
 assert s['duck']==80 and sum(a['bed']=='pad' for a in s['scenes'].values())==1
 launch()
 click('음향 연출 해제')
 assert p.locator(".timeline audio").first.get_attribute("src")==original["data"]
 assert not errors,errors
 b.close()
 print('Sound PASS')
