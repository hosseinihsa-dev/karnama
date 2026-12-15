"""Measure and exercise the add-task action row on mobile and desktop."""
from datetime import datetime
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import expect, sync_playwright

SITE=Path(__file__).with_name('index.html').resolve().as_uri()
NOTE='فردا گزارش را ساعت ۱۶:۳۰ ارسال کنم'

def compare(page, side_by_side):
    voice=page.locator('#voice-input')
    submit=page.locator('#submit')
    expect(voice).to_be_in_viewport(ratio=1)
    expect(submit).to_be_in_viewport(ratio=1)
    actual=page.evaluate("""() => {
      const pair = ['submit','voice-input'].map(id=>document.getElementById(id));
      return pair.map(button=>{
        const rect=button.getBoundingClientRect(),css=getComputedStyle(button);
        const label=[...button.querySelectorAll('span')].find(el=>getComputedStyle(el).display!=='none') || button;
        return {x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom,w:rect.width,h:rect.height,
          font:css.fontSize,weight:css.fontWeight,bg:css.backgroundColor,image:css.backgroundImage,
          fits:button.scrollWidth<=button.clientWidth+1&&label.scrollWidth<=label.clientWidth+1,
          hit:button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
      });
    }""")
    save, mic=actual
    assert save['font']==mic['font']=='15px' and save['weight']==mic['weight']=='700', actual
    assert save['h']>=44 and mic['h']>=44 and save['w']>=44 and mic['w']>=44, actual
    assert (save['bg'],save['image']) != (mic['bg'],mic['image']), actual
    assert save['fits'] and mic['fits'] and save['hit'] and mic['hit'], actual
    assert (abs(save['y']-mic['y'])<1 and mic['right']<save['x']) if side_by_side else save['bottom']<mic['y'], actual
    return save,mic

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for width,height in ((280,540),(320,480),(393,852),(1280,800)):
        page=browser.new_page(timezone_id='Asia/Tehran',viewport={'width':width,'height':height},
                              is_mobile=width<500,has_touch=width<500,reduced_motion='reduce')
        page.add_init_script("""window.SpeechRecognition=class {
          start(){window.testRecognition=this}
          stop(){this.onend()}
          abort(){this.onend()}
        };""")
        page.clock.set_fixed_time(datetime(2026,12,10,12,tzinfo=ZoneInfo('Asia/Tehran')))
        page.goto(SITE)
        page.evaluate("()=>{S.tasks=[];S.projects=[];save();render()}")
        page.locator('[data-act="addTask"]').first.click()
        voice=page.locator('#voice-input')
        submit=page.locator('#submit')
        expect(submit).to_have_text('ثبت کار')
        expect(voice).to_have_accessible_name('ضبط صدا')
        compare(page,width>=300)
        voice.click()
        expect(voice).to_have_accessible_name('پایان ضبط')
        expect(voice.locator('.voice-stop')).to_be_visible()
        expect(voice).to_have_css('background-color','rgb(75, 41, 50)')
        assert page.evaluate('testRecognition.lang')=='fa-IR'
        page.evaluate("""text=>testRecognition.onresult({
          resultIndex:0,results:[Object.assign([{transcript:text}],{isFinal:true})]
        })""",NOTE)
        expect(page.locator('#draft')).to_have_value('گزارش را ارسال کنم')
        expect(page.locator('#note-box-wrap')).to_be_hidden()
        active_save,recording=compare(page,width>=300)
        assert 'gradient' in active_save['image']
        voice.click()
        expect(voice).to_have_accessible_name('ضبط صدا')
        expect(voice).to_have_css('background-color','rgb(38, 43, 53)')
        _,ready=compare(page,width>=300)
        assert ready['bg']!=recording['bg'], (ready,recording)
        submit.click()
        expect(page.locator('#ov')).to_be_hidden()
        [task]=json.loads(page.evaluate("localStorage.getItem('karnama.v1')"))['tasks']
        assert task['title']=='گزارش را ارسال کنم' and task['note']=='' and task['time']=='16:30'
        page.reload()
        page.locator('#menu-btn').click()
        page.locator('#menu-tasks').click()
        page.locator('[data-act="taskMode"][data-v="all"]').click()
        page.locator(f'[data-act="edit"][data-id="{task["id"]}"]').click()
        expect(submit).to_have_text('ذخیره‌ی تغییرات')
        compare(page,width>=300)
        submit.click()
        expect(page.locator('#ov')).to_be_hidden()
        assert len(json.loads(page.evaluate("localStorage.getItem('karnama.v1')"))['tasks'])==1
        print(f'{width}×{height}: button layout, colors, equal type, simulated recording, save and edit passed.')
        page.close()
    browser.close()
