"""Verify that an unfinished date-only task changes sections at local midnight."""
from datetime import datetime
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright


def local_time(day, hour, minute=0, second=0):
    return datetime(2026, 12, day, hour, minute, second, tzinfo=ZoneInfo('Asia/Tehran'))


def saved_tasks(page):
    return json.loads(page.evaluate("localStorage.getItem('karnama.v1')"))['tasks']


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(timezone_id='Asia/Tehran', viewport={'width': 360, 'height': 640},
                            is_mobile=True, has_touch=True)
    page.clock.install(time=local_time(8, 23, 58))
    page.clock.pause_at(local_time(8, 23, 59, 58))
    root = Path(os.getenv('KARNAMA_ROOT', Path(__file__).resolve().parent))
    page.goto((root / 'index.html').resolve().as_uri())
    page.evaluate("""() => {
      const base = {c:4,p:1,s:1,date:'2026-12-08',time:null,done:false,rep:null,meta:{domain:'work'}};
      S.space='work';
      S.tasks = [
        {...base,id:1701,title:'گزارش سه‌شنبه'},
        {...base,id:1702,title:'جلسه سه‌شنبه',time:'16:30'},
        {...base,id:1703,title:'گزارش چهارشنبه',date:'2026-12-09'},
        {...base,id:1704,title:'گزارش پنجشنبه',date:'2026-12-10'},
        {...base,id:1705,title:'گزارش تکمیل‌شده',done:true},
        {...base,id:1706,title:'کار هفتگی',rep:'هر هفته',doneOn:{'2026-12-08':1}},
        {...base,id:1707,title:'گزارش روزانه',p:2,rep:'هر روز',doneOn:{'2026-12-08':1}},
      ];
      save();render();
    }""")
    original = saved_tasks(page)

    late = page.locator('.advisor-late-tasks')
    following = page.locator('#advisor-next-tasks')
    proposal = page.locator('.advisor-proposal')
    following.locator('summary').click()
    expect(page.locator('.coach-date')).to_have_text('سه‌شنبه ۱۷ آذر')
    expect(late.get_by_text('جلسه سه‌شنبه', exact=True)).to_be_visible()
    expect(late.get_by_text('گزارش سه‌شنبه', exact=True)).to_have_count(0)
    expect(proposal.get_by_text('گزارش سه‌شنبه', exact=True)).to_be_visible()

    # The tab is already open; no navigation or manual refresh at midnight.
    page.clock.run_for(2200)
    expect(page.locator('.coach-date')).to_have_text('چهارشنبه ۱۸ آذر')
    expect(late.get_by_text('گزارش سه‌شنبه', exact=True)).to_be_visible()
    expect(late.get_by_text('جلسه سه‌شنبه', exact=True)).to_be_visible()
    expect(following.get_by_text('گزارش سه‌شنبه', exact=True)).to_have_count(0)
    expect(proposal.get_by_text('گزارش سه‌شنبه', exact=True)).to_have_count(0)
    expect(late.get_by_text('گزارش چهارشنبه', exact=True)).to_have_count(0)
    expect(following.get_by_text('گزارش پنجشنبه', exact=True)).to_be_visible()
    expect(following.get_by_text('کار هفتگی', exact=True)).to_be_visible()
    expect(late.get_by_text('کار هفتگی', exact=True)).to_have_count(0)
    expect(following.locator('button[data-act="toggle"][data-id="1706"]')).to_have_attribute('data-date', '2026-12-15')
    expect(following.get_by_text('گزارش روزانه', exact=True)).to_be_visible()
    expect(following.locator('button[data-act="toggle"][data-id="1707"]')).to_have_attribute('data-date', '2026-12-09')
    expect(late.get_by_text('گزارش روزانه', exact=True)).to_have_count(0)
    expect(page.get_by_text('گزارش تکمیل‌شده', exact=True)).to_have_count(0)
    assert saved_tasks(page) == original

    page.reload()
    expect(late.get_by_text('گزارش سه‌شنبه', exact=True)).to_be_visible()
    expect(following.get_by_text('گزارش سه‌شنبه', exact=True)).to_have_count(0)
    expect(late.get_by_text('گزارش چهارشنبه', exact=True)).to_have_count(0)
    assert saved_tasks(page) == original
    # Simulate visibility return with no timer callbacks while the clock changes.
    page.clock.set_system_time(local_time(8, 23, 59, 58))
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(page.locator('.coach-date')).to_have_text('سه‌شنبه ۱۷ آذر')
    page.evaluate("Object.defineProperty(document, 'hidden', {configurable:true, value:true})")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.clock.set_system_time(local_time(9, 10))
    expect(page.locator('.coach-date')).to_have_text('سه‌شنبه ۱۷ آذر')
    page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    expect(page.locator('.coach-date')).to_have_text('چهارشنبه ۱۸ آذر')
    expect(late.get_by_text('گزارش سه‌شنبه', exact=True)).to_be_visible()
    expect(following.get_by_text('گزارش سه‌شنبه', exact=True)).to_have_count(0)
    expect(following.locator('button[data-act="toggle"][data-id="1706"]')).to_have_attribute('data-date', '2026-12-15')
    expect(following.get_by_text('گزارش روزانه', exact=True)).to_be_visible()
    expect(following.locator('button[data-act="toggle"][data-id="1707"]')).to_have_attribute('data-date', '2026-12-09')
    expect(late.get_by_text('گزارش روزانه', exact=True)).to_have_count(0)
    assert saved_tasks(page) == original
    print('Foreground rollover, reload, and simulated visibility return: one-off moved, daily and weekly keys preserved; storage unchanged')
    browser.close()
