"""Verify that project cards are chronological and read-only."""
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
    return group.locator('xpath=../..').locator(':scope > .list > .task')


def check_order(rows, dates):
    actual = rows.locator('.project-task-date time').evaluate_all(
        'times=>times.map(time=>time.dateTime)')
    assert actual == dates, actual


def check_review_only(page, row, label):
    expect(row.locator('[data-act], button, input, [tabindex]')).to_have_count(0)
    expect(row.locator('.ttl')).to_have_css('text-decoration-line','none')
    status = row.get_by_role('img',name=label,exact=True)
    expect(status).to_be_visible()
    if label == 'انجام‌شده':
        expect(status).to_have_text('✓')
    row.locator('.ttl').click()
    expect(page.locator('#ov')).to_be_hidden()
    status.click()
    expect(page.locator('#ov')).to_be_hidden()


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
            {...base,id:105,date:'2026-12-08',title:'کار دیگر در همان تاریخ',
             meta:{...base.meta,project:parent.id}},
            {...base,id:106,date:'2026-12-07',title:'کار قدیمی زیرپروژه',
             meta:{...base.meta,project:child.id}},
            {...base,id:107,date:'2026-11-29',title:'کار قدیمی بدون پروژه'},
          ];
          save(); render();
        }""")
        storage = page.evaluate("localStorage.getItem('karnama.v1')")
        page.locator('#menu-btn').click()
        page.locator('#menu-categories').click()
        root_rows = show_project(page, 'هماهنگی پروژه')
        check_order(root_rows, ['2025-12-08','2026-12-08','2026-12-08'])
        expect(root_rows.locator('.ttl')).to_have_text(['ارسال گزارش','ارسال گزارش','کار دیگر در همان تاریخ'])
        done, timed = root_rows.nth(0), root_rows.nth(1)
        check_date(done, '2025-12-08', 'دوشنبه ۱۷ آذر ۱۴۰۴')
        check_date(timed, '2026-12-08', 'سه‌شنبه ۱۷ آذر ۱۴۰۵')
        expect(timed.locator('.chips').get_by_text('۱۶:۳۰',exact=True)).to_be_visible()
        check_review_only(page, done, 'انجام‌شده')
        check_review_only(page, timed, 'انجام‌نشده')
        child_rows = show_project(page, 'زیرپروژهٔ طراحی')
        check_order(child_rows, ['2026-12-07','2026-12-10'])
        weekly = child_rows.nth(1)
        check_date(weekly, '2026-12-10', 'پنجشنبه ۱۹ آذر ۱۴۰۵', prefix='شروع تکرار: ')
        expect(weekly.locator('.chips').get_by_text('هر هفته',exact=True)).to_be_visible()
        check_review_only(page, weekly, 'تکرارشونده')
        unassigned = show_project(page, 'بدون پروژه')
        check_order(unassigned, ['2026-11-29','2026-12-23'])
        check_date(unassigned.nth(1), '2026-12-23', 'چهارشنبه ۲ دی ۱۴۰۵')
        expect(unassigned.nth(1).locator('.chips').get_by_text('صبح',exact=True)).to_have_count(0)
        check_review_only(page, unassigned.nth(1), 'انجام‌نشده')
        assert page.evaluate("localStorage.getItem('karnama.v1')") == storage
        assert page.evaluate('JSON.stringify(S.tasks)') == page.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('karnama.v1')).tasks)")

        # Regular task management remains interactive outside the Projects view.
        page.locator('#menu-btn').click()
        page.locator('#menu-tasks').click()
        page.locator('[data-act="taskMode"][data-v="all"]').click()
        expect(page.locator('.project-task-date')).to_have_count(0)
        managed = card(page,102)
        expect(managed.locator('.ttl')).to_have_css('text-decoration-line','line-through')
        managed.locator('button.box.on').click()
        expect(managed.locator('button.box.on')).to_have_count(0)
        assert not page.evaluate('byId(102).done')
        card(page,101).locator('.ttl').click()
        expect(page.locator('#ov')).to_be_visible()
        assert page.evaluate('S.edit') == 101
        page.close()
        print(f'{width}×{height}: date order, read-only project cards and editable task management passed.')
    browser.close()
