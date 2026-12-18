import os,json,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pl,tempfile.TemporaryDirectory() as tmp:
 b=pl.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 for auto in [False,True]:
  p=b.new_page(viewport={'width':1366,'height':768})
  p.set_default_timeout(5000)
  if auto:
   p.add_init_script("""window.nuniAI={request:async(...args)=>{
    window.sent=args;const key=JSON.parse(args[2].split('형식 ')[1].split('\\n')[0]).key
    return JSON.stringify({key,scenes:[1,2,3,4].map(i=>({id:'S0'+i,move:i===1?'ne':'left',tone:'mist',curve:'smooth',strength:80,reason:'시선 이동'}))})}}""")
  p.on('dialog',lambda d:d.accept())
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
  p.get_by_role('button',name='＋ 새 작품',exact=True).click()
  p.locator('input[accept=".json"]').set_input_files('examples/NUNI-Studio-v2-0.20.0-demo.nuni.json')
  p.locator('nav button').nth(7).click()
  click=lambda x:p.get_by_text(x,exact=True).first.click()
  click('AI 통합 연출')
  expect(p.locator('.fxList button')).to_have_count(4)
  expect(p.get_by_label('S02 적용',exact=True)).not_to_be_checked()
  expect(p.locator('.fxList input:checked')).to_have_count(3)
  p.locator('.fxList button').nth(2).click()
  click('기존 보기');click('추천 보기')
  if not auto:
   if os.getenv('DIRECTOR_PREVIEW'):p.screenshot(path=os.environ['DIRECTOR_PREVIEW'])
   for w,h in [(1024,680),(1280,720),(1920,1080)]:
    p.set_viewport_size({'width':w,'height':h})
    assert p.evaluate("""[...document.querySelectorAll('.fxBottom button,.fxTop button,.fxActions button,.fxDisplay')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.height>0})""")
   click('요청문 · 응답 입력')
   prompt=p.get_by_label('효과 추천 요청문').input_value()
   assert 'data:' not in prompt and 'quietMs' in prompt and '"light":' in prompt
   key=json.loads(prompt.split('형식 ')[1].split('\n')[0])['key']
   p.get_by_label('효과 추천 응답').fill('{}');click('응답 검증')
   expect(p.locator('.fxBottom')).to_contain_text('일치하지 않습니다')
   p.get_by_label('효과 추천 응답').fill(json.dumps(dict(key=key,scenes=[dict(id='S0'+str(i),move='ne',tone='mist',curve='smooth',strength=80,reason='설명') for i in range(1,5)])))
   click('응답 검증')
  else:
   click('Gemini에 추천 요청')
   expect(p.locator('.fxChoices b')).to_have_text('Gemini')
   args=p.evaluate('window.sent')
   assert args[0]=='effects' and len(args)==3 and 'base64' not in args[2]
  p.get_by_label('S04 적용',exact=True).uncheck()
  click('선택 2개 적용')
  expect(p.get_by_label('사진 효과',exact=True)).to_have_value('ne')
  expect(p.get_by_label('빛과 초점')).to_have_value('mist')
  with p.expect_download() as dl:click('작품 백업 ↓')
  dl.value.save_as(tmp+'/test.json')
  cuts=json.loads(Path(tmp+'/test.json').read_text())['takes'][0]['mix']['cuts']
  assert len(cuts)==3 and next(x for k,x in cuts.items() if 'S02' in k)['move']=='spiralOut'
  click('추천 적용 취소')
  expect(p.get_by_label('사진 효과',exact=True)).to_have_value('still')
  assert not errors,errors
  p.close()
  print('PASS','connector mock' if auto else 'manual')
 b.close()
