import os,re,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
# P1 process checks: main path, recording preflight, takes, untimed captions, MP4 readiness.
shots=os.getenv('SHOTS')
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
 f=tmp+'/mic.wav'
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=frequency=540:duration=30','-af','volume=0.5','-ar','48000',f],check=True)
 b=pl.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+f])
 url=Path('NUNI-Studio-v2-0.20.0.html').resolve().as_uri()
 p=b.new_page(viewport={'width':1366,'height':768});p.set_default_timeout(6000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 shot=lambda n:shots and p.screenshot(path=shots+'/'+n+'.png')
 p.goto(url)
 expect(p.locator('.workFoot .readiness')).to_contain_text('브라우저판')
 p.get_by_role('button',name='＋ 새 작품',exact=True).click()
 advance=p.locator('.advance')
 p.locator('.body').fill('작은 눈이 내려\n\n아침이 환해진다')
 expect(advance).to_have_text('다음 · 낭송 녹음 →');expect(p.locator('.detour')).to_have_text('작품 분석 · 선택')
 advance.click();expect(p.locator('main')).to_have_attribute('data-step','1')
 # input level before recording
 expect(p.locator('.inputHint')).to_have_text('입력 양호')
 assert p.locator('.level div').evaluate('e=>parseFloat(e.style.width)')>10
 shot('p1-record-ready')
 # countdown, then a take
 p.get_by_text('● 녹음 시작').click()
 expect(p.locator('button.record')).to_have_text('취소 · 3');expect(p.locator('.counter')).to_have_text('3')
 expect(advance).to_be_disabled();shot('p1-countdown')
 p.get_by_text('■ 녹음 완료').wait_for(timeout=5000);p.wait_for_timeout(1200);p.get_by_text('■ 녹음 완료').click()
 expect(p.locator('.counterLabel')).to_have_text('현재 테이크 길이')
 assert p.locator('.counter').inner_text()!='00:00.000'
 # an unsaved new recording asks for a backup; closing hides it for that recording only
 nudge=p.locator('.backupNudge');expect(nudge).to_be_visible()
 p.get_by_label('백업 안내 닫기').click();expect(nudge).to_have_count(0)
 # rail stages and the menu for leaving this work
 expect(p.locator('nav .railGroup')).to_have_text(['준비','낭송','영상','출력'])
 expect(p.get_by_role('button',name='＋ 새 작품')).to_be_hidden()
 p.locator('.fileMenu summary').click();expect(p.get_by_role('button',name='＋ 새 작품')).to_be_visible()
 p.locator('.counter').click();expect(p.get_by_role('button',name='＋ 새 작품')).to_be_hidden()
 # cancel a countdown, then record without one
 p.get_by_text('● 녹음 시작').click();p.get_by_text('취소 · 3').click()
 expect(p.locator('button.record')).to_have_text('● 녹음 시작');p.wait_for_timeout(3300)
 expect(p.locator('.takeRow')).to_have_count(1)
 p.get_by_label('시작 전 3초 카운트다운').uncheck()
 p.get_by_text('● 녹음 시작').click();p.get_by_text('■ 녹음 완료').wait_for(timeout=1500)
 p.wait_for_timeout(800);p.get_by_text('■ 녹음 완료').click()
 rows=p.locator('.takeRow');expect(rows).to_have_count(2)
 expect(nudge).to_be_visible()
 with p.expect_download():p.locator('.backupNudge button').first.click()
 expect(nudge).to_have_count(0)
 expect(rows.nth(1).locator('button').first).to_contain_text('★ 녹음 2.wav')
 # rename the first take and save it with an extension
 p.get_by_label('녹음 1.wav 이름 바꾸기').click()
 p.get_by_label('테이크 이름').fill('첫 낭송');p.keyboard.press('Enter')
 rows.nth(0).locator('button').first.click()
 expect(rows.nth(0).locator('button').first).to_contain_text('★ 첫 낭송')
 with p.expect_download() as dl:p.get_by_text('음성 저장 ↓').click()
 assert dl.value.suggested_filename=='첫 낭송.wav',dl.value.suggested_filename
 shot('p1-takes')
 # delete the second take; the selected one stays selected
 p.get_by_label('녹음 2.wav 삭제').click()
 expect(rows).to_have_count(1);expect(rows.nth(0)).to_contain_text('★ 첫 낭송')
 expect(advance).to_have_text('자막 맞추기 →');expect(p.locator('.detour')).to_have_text('음성 편집 · 선택')
 expect(p.locator('footer')).not_to_contain_text('자막 맞추기')
 # untimed captions: a task, not errors
 advance.click();expect(p.locator('main')).to_have_attribute('data-step','3')
 expect(p.locator('.invalidCue')).to_have_count(0);expect(p.locator('.issue')).to_have_count(0)
 expect(p.locator('nav button').nth(4)).to_contain_text('시간 지정 전 2행')
 expect(p.locator('.workflowBar span')).to_contain_text('M을 누르세요')
 expect(p.locator('.workflowBar .detour')).to_have_count(0)
 shot('p1-captions')
 # one-click estimate fills the times (marked for review) and can be undone
 p.get_by_role('button',name='소리 구간으로 자동 맞추기').click()
 expect(p.locator('.syncSuggest')).to_have_count(0)
 assert p.locator('#cue1 input[type=number]').first.input_value()
 expect(p.locator('nav button').nth(4)).not_to_contain_text('시간 지정 전')
 p.get_by_text('이전 자막 복원').click()
 expect(p.locator('.syncSuggest')).to_be_visible()
 p.locator('#cue0 input[type=number]').first.fill('0.2')
 expect(p.locator('.invalidCue')).to_have_count(2);expect(p.locator('.issue')).to_be_visible()
 p.get_by_text('자동 저장됨').wait_for()
 p.get_by_role('button',name='작품 관리').click()
 expect(p.locator('.workRow')).to_contain_text('1행 ·')
 # desktop app: a missing FFmpeg feature shows before any work starts
 p.add_init_script("window.nuniExport={run:async()=>'',cancel(){},check:async()=>({ok:false,version:'6.1',missing:['ass','libx264']})}")
 p.reload()
 badge=p.locator('.workFoot .readiness')
 expect(badge).to_contain_text('FFmpeg 6.1 · 필요한 기능 없음');expect(badge).to_contain_text('ass, libx264')
 expect(badge.get_by_role('button',name='다시 확인')).to_be_visible()
 shot('p1-readiness')
 assert not errors,errors
 print('PROCESS PASS')
