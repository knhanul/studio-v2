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
    return JSON.stringify({key,caption:"동화",scenes:[1,2,3,4].map(i=>({id:'S0'+i,weather:"rain",join:i===1?"cut":"fade",ms:500,move:i===1?'ne':'left',tone:'mist',curve:'smooth',strength:80,reason:'시선 이동'}))})}}""")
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
  if auto:
   click('Gemini에 추천 요청')
   expect(p.locator('.fxChoices b')).to_have_text('Gemini')
  click('전체 선택')
  click('기존 장면 설정 보호')
  click('전체 자막 변경 · '+('동화' if auto else '여운'))
  p.locator('.fxList button').nth(2).click()
  click('일시정지')
  p.get_by_label('연출 미리보기 위치').fill('1750')
  expect(p.locator('.fxDisplay .weatherLayer')).to_have_attribute('data-kind','rain' if auto else 'sun')
  if not auto and os.getenv('SHOT17'):p.screenshot(path=os.environ['SHOT17'])
  click('기존 보기')
  expect(p.locator('.fxDisplay .weatherLayer')).to_have_attribute('data-kind','snow')
  click('추천 보기')
  click('선택 4개 적용')
  with p.expect_download() as dl:click('작품 백업 ↓')
  out=os.getenv('DEMO17') if not auto else None
  dl.value.save_as(out or tmp+'/take.json')
  t=json.loads(Path(out or tmp+'/take.json').read_text())['takes'][0]
  old=json.loads(Path('examples/NUNI-Studio-v2-0.20.0-demo.nuni.json').read_text())['takes'][0]
  assert t['data']==old['data'] and t['cues']==old['cues']
  assert t['mix']['lettering']['enter']==('zoom' if auto else 'soft')
  assert len(t['mix']['cuts'])==4
  assert len(t['mix']['transitions']['entries'])>=3
  click('추천 적용 취소')
  expect(p.get_by_label('사진 효과',exact=True)).to_have_value('still')
  assert not errors,errors
  p.close()
  print('integrated PASS',auto)
 b.close()
