"""One recurring task keeps its details as its card turns green, then red."""
from datetime import datetime
import os
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import expect, sync_playwright

SITE=Path(__file__).with_name('index.html').resolve().as_uri()
PROJECT='پروژهٔ آزمایشی'
TITLE='پیگیری هفتگی تیم'
KEY="localStorage.getItem('karnama.v1')"

def local_time(hour,minute):
    return datetime(2026,12,10,hour,minute,tzinfo=ZoneInfo('Asia/Tehran'))

def date_advance(page,hour,minute):
    page.clock.set_fixed_time(local_time(hour,minute))
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")

def details(card,labelled=False):
    return [
        card.get_by_text(PROJECT,exact=True).locator('xpath=..'),
        card.get_by_text('ساعت ۱۱:۰۰' if labelled else '۱۱:۰۰',exact=True),
        card.locator('.chip').get_by_text('هر هفته',exact=True),
    ]

def contrast(bg,fg):
    def lum(rgb):
        srgb=[int(x)/255 for x in rgb.removeprefix('rgb(').removesuffix(')').split(',')]
        vals=[x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in srgb]
        return sum(x*w for x,w in zip(vals,(.2126,.7152,.0722)))
    a,b=sorted([lum(bg),lum(fg)])
    return (b+.05)/(a+.05)

def assert_palette(card,bg,fg,labelled=False):
    assert contrast(bg,fg)>=4.5
    for chip in details(card,labelled):
        expect(chip).to_be_visible(timeout=2000)
        expect(chip).to_have_css('background-color',bg,timeout=2000)
        expect(chip).to_have_css('color',fg,timeout=2000)
        assert chip.evaluate("""el=>{
          const c=el.closest('.task,.advisor-proposal').getBoundingClientRect();
          const r=el.getBoundingClientRect();
          return r.left>=c.left-1&&r.right<=c.right+1&&el.scrollWidth<=el.clientWidth+1;
        }""")
    expect(card.locator('.project-color-dot')).to_have_css('background-color','rgb(255, 179, 186)')

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for width,height in ((320,480),(393,852),(1280,800)):
        page=browser.new_page(timezone_id='Asia/Tehran',viewport={'width':width,'height':height},
                              is_mobile=width<500,has_touch=width<500,reduced_motion='reduce')
        page.clock.set_fixed_time(local_time(9,50))
        page.goto(SITE)
        page.evaluate("""([project,title])=>{
          S.space='work';
          S.projects=[{id:'p-test',name:project,parentId:null,color:'#ffb3ba'}];
          const base={c:4,p:1,s:0,date:'2026-12-10',done:false,meta:{domain:'work',project:'p-test'}};
          S.tasks=[
            {...base,id:201,time:'10:00',title:'قرار آزمایشی زودتر'},
            {...base,id:202,time:'11:00',title,rep:'هر هفته',rem:true},
          ];
          save(); render();
        }""",[PROJECT,TITLE])
        before=page.evaluate(KEY)
        upcoming=page.locator('.advisor-proposal')
        expect(upcoming.get_by_text('قرار آزمایشی زودتر',exact=True)).to_be_visible()
        page.locator('#advisor-next-tasks summary').click()
        neutral=page.locator('#advisor-next-tasks .task').filter(has_text=TITLE)
        neutral_project,neutral_time,neutral_repeat=details(neutral)
        expect(neutral_project).to_have_css('background-color','rgb(30, 32, 39)')
        expect(neutral_time).to_have_css('background-color','rgb(30, 32, 39)')
        expect(neutral_repeat).to_have_css('background-color','rgba(127, 178, 232, 0.12)')
        expect(neutral.get_by_text('یادآور',exact=True)).to_have_css('color','rgb(181, 218, 50)')

        date_advance(page,10,1)
        expect(upcoming.get_by_text('کار زمان‌دار بعدی',exact=True)).to_be_visible()
        expect(upcoming.get_by_role('heading',name=TITLE)).to_be_visible()
        assert_palette(upcoming,'rgb(53, 71, 43)','rgb(226, 239, 212)',labelled=True)

        date_advance(page,11,1)
        late=page.locator('.advisor-late-tasks .task').filter(has_text=TITLE)
        expect(late).to_have_css('background-color','rgb(42, 25, 29)')
        assert_palette(late,'rgb(71, 40, 49)','rgb(255, 215, 221)')
        expect(late.get_by_text('یادآور',exact=True)).to_have_css('color','rgb(181, 218, 50)')
        assert page.evaluate(KEY)==before
        page.evaluate("""()=>{
          TEAM.inbox=[{
            id:'del-901',teamId:'t-m',teamName:'تولید محتوا',fromUserId:'u-s',fromName:'سمانه نظریان',
            toUserId:'u-me',title:'ساخت اکانت فیس‌بوک',note:'',date:'2026-12-10',time:'10:30',slot:0,priority:1,status:'pending'
          }];
          render();
        }""")
        late_del=page.locator('.advisor-late-tasks .task').filter(has_text='ساخت اکانت فیس‌بوک')
        for chip_txt in ('تولید محتوا','۱۰:۳۰','از طرف سمانه نظریان'):
            ch=late_del.get_by_text(chip_txt,exact=True)
            expect(ch).to_have_css('background-color','rgb(71, 40, 49)')
            expect(ch).to_have_css('color','rgb(255, 215, 221)')
        page.close()
        print(f'{width}×{height}: neutral → scheduled → overdue colors and intact task metadata passed.')
    browser.close()
