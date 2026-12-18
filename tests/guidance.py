import os,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
# P3: first-run quick start, locked steps that say how to open them, shortcut list,
# and in-page notices (with a way forward) in place of alert().
shots=os.getenv('SHOTS')
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 # No microphone at all, so recording must fail with a notice, not an alert.
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1366,'height':768});p.set_default_timeout(6000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 dialogs=[];p.on('dialog',lambda d:(dialogs.append(d.message),d.accept()))
 shot=lambda n:shots and p.screenshot(path=shots+'/'+n+'.png')
 p.add_init_script("localStorage.setItem('nuni-countdown','0')")
 p.goto(Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri())
 # quick start on an empty list, and a sample poem that opens straight on recording
 expect(p.locator('.quickStart li')).to_have_count(3);shot('p3-quickstart')
 p.get_by_role('button',name='예제 시로 바로 녹음해 보기').click()
 expect(p.locator('main')).to_have_attribute('data-step','1')
 expect(p.locator('article')).to_contain_text('아무도 밟지 않은 길 위에')
 # recording without a microphone: a notice with a retry, no alert
 p.get_by_text('● 녹음 시작').click()
 note=p.locator('.notice.error');expect(note).to_contain_text('마이크를 쓸 수 없습니다')
 expect(note.get_by_role('button',name='다시 시도')).to_be_visible()
 shot('p3-notice')
 note.get_by_label('알림 닫기').click();expect(note).to_have_count(0)
 # a locked step explains itself, and offers the step that opens it
 p.get_by_role('button',name='스토리보드',exact=True).click()
 info=p.locator('.notice.info');expect(info).to_contain_text('스토리보드은(는) 낭송을 녹음하거나 음성을 가져오면 열립니다.')
 expect(p.locator('main')).to_have_attribute('data-step','1')
 expect(info.get_by_role('button')).to_have_count(1)   # already on the step that opens it: close only
 p.get_by_role('button',name='작품 준비',exact=True).click();expect(p.locator('main')).to_have_attribute('data-step','0')
 p.get_by_role('button',name='영상 출력',exact=True).click()
 info.get_by_role('button',name='낭송 녹음(으)로').click()
 expect(p.locator('main')).to_have_attribute('data-step','1')
 # shortcut list: per step plus the general ones; ? toggles, a click outside closes
 keys=p.locator('.keysMenu')
 p.keyboard.press('?');expect(keys).to_have_attribute('open','')
 expect(keys.locator('dt')).to_contain_text(['Space · ↓','↑ · Backspace','Ctrl + Enter','Alt + ←','?'])
 shot('p3-keys')
 p.locator('.counter').click();expect(keys).not_to_have_attribute('open','')
 # a file that is not a work backup
 Path(tmp+'/bad.json').write_text('{"version":1}')
 p.locator('header input[accept=".json"]').set_input_files(tmp+'/bad.json')
 expect(p.locator('.notice.error')).to_contain_text('‘bad.json’은(는) 누니 스튜디오 작품 백업(.nuni.json)이 아니거나 손상되었습니다.')
 # the work list names its checks like the step list, grouped the same way
 p.get_by_text('자동 저장됨').wait_for()
 p.get_by_role('button',name='작품 관리').click()
 expect(p.locator('.workSteps small')).to_have_text(['준비','낭송','영상','출력'])
 expect(p.locator('.workSteps span').first).to_have_text('✓ 작품 준비')
 assert not dialogs,dialogs
 assert not errors,errors
 print('GUIDANCE PASS')
