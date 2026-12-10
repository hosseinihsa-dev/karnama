"""Verify Persian scheduled dates in expanded project cards."""
from datetime import datetime
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent
CLOCK = datetime(2026, 12, 9, 10, tzinfo=ZoneInfo('Asia/Tehran'))


def card(page, task_id):
    return page.locator('.task').filter(has=page.locator(f'[data-act="edit"][data-id="{task_id}"]'))


def show_project(page, name):
    group = page.locator('summary > b').get_by_text(name, exact=True)
    group.click()


def check_date(row, date, label, *, prefix=''):
    row.scroll_into_view_if_needed()
    line = row.locator('.project-task-date')
    time = line.locator('time')
    expect(line).to_be_visible(timeout=1500)
    expect(line).to_have_text(prefix + label)
    expect(time).to_have_attribute('datetime', date)
    assert line.evaluate("""line => {
        const range = document.createRange();
        range.selectNodeContents(line);
        const title = line.parentElement.querySelector('.ttl').getBoundingClientRect();
        const row = line.closest('.task').getBoundingClientRect();
        const text = [...range.getClientRects()].filter(r=>r.width&&r.height);
        return text.length && text.every(r => r.left >= row.left && r.right <= row.right
            && r.top >= title.bottom - 2 && r.bottom <= row.bottom
            && r.left >= 0 && r.right <= innerWidth);
    }"""), f'Clipped or misplaced date for {date}'


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for width, height in ((320, 480), (393, 852), (1280, 800)):
        page = browser.new_page(timezone_id='Asia/Tehran', viewport={'width':width,'height':height},
                                is_mobile=width < 500, has_touch=width < 500, reduced_motion='reduce')
        page.clock.set_fixed_time(CLOCK)
        page.goto((ROOT / 'index.html').as_uri())
        page.evaluate("""() => {
          S.space='work'; S.tasks=[]; S.projects=[];
          const parent=createWorkProject('هماهنگی پروژه',null);
          const child=createWorkProject('زیرپروژهٔ طراحی',parent.id);
          const base={c:4,p:1,s:0,rep:null,time:null,done:false,meta:{domain:'work'}};
          S.tasks=[
            {...base,id:101,date:'2026-12-08',time:'16:30',s:1,
             title:'ارسال گزارش',note:'یادداشت آزمایشی',meta:{...base.meta,project:parent.id}},
            {...base,id:102,date:'2025-12-08',done:true,
             title:'ارسال گزارش',meta:{...base.meta,project:parent.id}},
            {...base,id:103,date:'2026-12-10',rep:'هر هفته',
             title:'پیگیری هفتگی طراحی',meta:{...base.meta,project:child.id}},
            {...base,id:104,date:'2026-12-23',title:'کار بدون پروژه'},
          ];
          save(); render();
        }""")
        storage = page.evaluate("localStorage.getItem('karnama.v1')")
        page.locator('#menu-btn').click()
        page.locator('#menu-categories').click()
        show_project(page, 'هماهنگی پروژه')
        check_date(card(page,101), '2026-12-08', 'سه‌شنبه ۱۷ آذر ۱۴۰۵')
        check_date(card(page,102), '2025-12-08', 'دوشنبه ۱۷ آذر ۱۴۰۴')
        expect(card(page,101).locator('.chips').get_by_text('۱۶:۳۰',exact=True)).to_be_visible()
        expect(card(page,102).locator('.box')).to_have_class('box on')
        expect(card(page,103).locator('.project-task-date')).to_be_hidden()
        show_project(page, 'زیرپروژهٔ طراحی')
        check_date(card(page,103), '2026-12-10', 'پنجشنبه ۱۹ آذر ۱۴۰۵', prefix='شروع تکرار: ')
        expect(card(page,103).locator('.chips').get_by_text('هر هفته',exact=True)).to_be_visible()
        show_project(page, 'بدون پروژه')
        check_date(card(page,104), '2026-12-23', 'چهارشنبه ۲ دی ۱۴۰۵')
        expect(card(page,104).locator('.chips').get_by_text('صبح',exact=True)).to_be_visible()
        assert page.evaluate("localStorage.getItem('karnama.v1')") == storage
        # Opening the card still opens the editor for the same task.
        card(page,101).locator('.ttl').click()
        expect(page.locator('#ov')).to_be_visible()
        assert page.evaluate('S.edit') == 101
        assert page.evaluate("localStorage.getItem('karnama.v1')") == storage
        page.reload()
        page.locator('#menu-btn').click()
        page.locator('#menu-tasks').click()
        page.locator('[data-act="taskMode"][data-v="all"]').click()
        expect(card(page,101)).to_be_visible()
        expect(page.locator('.project-task-date')).to_have_count(0)
        page.close()
        print(f'{width}×{height}: same-title dates, weekly start, subproject, unassigned, editing and view isolation passed.')
    browser.close()
