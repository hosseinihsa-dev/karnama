"""Check that the same hamburger control appears across the app shell."""
from datetime import datetime
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).with_name('index.html').resolve().as_uri()

def appearance(button):
    return button.evaluate("""button => {
      button.blur();
      const box = button.getBoundingClientRect();
      const css = getComputedStyle(button);
      const svg = button.querySelector('svg');
      const icon = getComputedStyle(svg);
      return {
        top: box.top, left: box.left, width: box.width, height: box.height,
        radius: css.borderRadius, background: css.backgroundColor, border: css.borderColor,
        iconWidth: icon.width, iconHeight: icon.height, stroke: icon.stroke,
        iconPath: svg.querySelector('path').getAttribute('d'),
        hittable: button.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2))
      };
    }""")


def use(locator, touch):
    locator.tap() if touch else locator.click()


def open_menu(page, touch):
    trigger = page.locator('#menu-btn')
    use(trigger, touch)
    expect(trigger).to_have_attribute('aria-expanded', 'true')
    expect(page.locator('#side-menu')).to_have_attribute('aria-hidden', 'false')
    expect(page.get_by_role('complementary',name='منوی chika')).to_be_visible()


def go(page, destination, touch):
    open_menu(page, touch)
    use(page.locator(f'#menu-{destination}'), touch)
    expect(page.locator('#menu-btn')).to_have_attribute('aria-expanded', 'false')
    expect(page.locator('#side-menu')).to_have_attribute('aria-hidden', 'true')


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for width, height, touch in ((320,480,True),(393,852,True),(852,393,True),(1280,800,False)):
        page = browser.new_page(timezone_id='Asia/Tehran', viewport={'width':width,'height':height},
                                is_mobile=touch, has_touch=touch, reduced_motion='reduce')
        page.clock.set_fixed_time(datetime(2026,12,10,10,tzinfo=ZoneInfo('Asia/Tehran')))
        page.goto(APP)
        page.evaluate("""() => {
          S.space='work'; S.projects=[];
          const project=createWorkProject('هماهنگی آزمایشی',null);
          S.tasks=Array.from({length:18},(_,i)=>({
            id:1000+i,title:'پیگیری '+i,c:4,p:1,s:1,date:'2026-12-10',
            done:false,time:'16:30',meta:{domain:'work',project:project.id}
          }));
          save();render();
        }""")
        storage = page.evaluate("localStorage.getItem('karnama.v1')")
        button = page.locator('#menu-btn')
        expect(page.locator('.coach-home')).to_be_visible()
        advisor = appearance(button)
        go(page,'tasks',touch)
        expect(page.get_by_role('heading',name='همه کارها')).to_be_visible()
        shared = appearance(button)
        assert advisor == shared, f'Advisor {advisor} differs from Tasks {shared}'
        assert shared['hittable'] and shared['width'] == shared['height'] == 44
        assert 18 <= shared['top'] <= 50 and 20 <= shared['left'] < 60, shared
        for mode in ('today','tomorrow','dates','done','all'):
            mode_button = page.locator(f'[data-act="taskMode"][data-v="{mode}"]')
            use(mode_button,touch)
            expect(mode_button).to_have_class('on')
            assert appearance(button) == shared, mode

        go(page,'categories',touch)
        expect(page.locator('.project-list')).to_be_visible()
        assert appearance(button) == shared
        use(page.locator('.project-group summary').get_by_text('هماهنگی آزمایشی',exact=True),touch)
        assert page.locator('main').evaluate("main => {main.scrollTop = main.scrollHeight;return main.scrollTop}") > 0
        assert appearance(button) == shared
        go(page,'settings',touch)
        expect(page.get_by_role('heading',name='تنظیمات')).to_be_visible()
        assert appearance(button) == shared

        button.press('Enter')
        expect(button).to_have_attribute('aria-expanded','true')
        page.keyboard.press('Escape')
        expect(button).to_have_attribute('aria-expanded','false')
        open_menu(page,touch)
        use(page.locator('#menu-close'),touch)
        expect(button).to_have_attribute('aria-expanded','false')
        open_menu(page,touch)
        if touch:
            page.touchscreen.tap(width-8, height//2)
        else:
            page.mouse.click(width-8, height//2)
        expect(button).to_have_attribute('aria-expanded','false')

        open_menu(page,touch)
        expect(page.locator('#menu-advisor')).to_have_count(0)
        expect(page.locator('#menu-daily-report')).to_have_count(0)
        expect(page.locator('#menu-outbox')).to_have_count(0)
        use(page.locator('#menu-close'),touch)
        use(page.locator('nav button[data-tab="0"]'),touch)
        expect(page.locator('.coach-home')).to_be_visible()
        assert appearance(button) == shared
        assert page.evaluate("localStorage.getItem('karnama.v1')") == storage
        page.close()
        print(f'{width}×{height}: matching menu across all main views; scrolling, tap/click and keyboard passed.')
    browser.close()
