"""Exercise same-name weekly schedules, backup and restore through the app."""
from datetime import datetime
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

TUE, THU = '2026-12-08', '2026-12-10'
TEHRAN = ZoneInfo('Asia/Tehran')
TASK = 'پیگیری هفتگی ساعت ۱۶:۳۰'
PROJECT_NAME = 'پروژهٔ آزمایشی'
ROOT = Path(os.getenv('KARNAMA_ROOT', Path(__file__).resolve().parent))


def saved(page):
    return json.loads(page.evaluate("localStorage.getItem('karnama.v1')"))


def next_rows(page):
    return page.locator('#advisor-next-tasks button[data-act="toggle"]').evaluate_all(
        "elements => elements.map(el => [Number(el.dataset.id), el.dataset.date])"
    )


def set_draft(page, date, second):
    page.clock.set_fixed_time(datetime(2026, 12, 7, 10, 0, second, tzinfo=TEHRAN))
    page.locator('[data-act="addTask"]').first.click()
    page.locator('#draft').fill(TASK)
    expect(page.locator('#prev [data-f="rep"]')).to_have_text('هر هفته')
    page.locator('#prev [data-f="date"]').click()
    page.locator(f'#pick [data-pick="{date}"]').click()
    picker = page.locator('#pick')
    if picker.evaluate("el => el.classList.contains('show')"):
        picker.locator('.bd').click(position={'x':2,'y':2})
    page.locator('#prev [data-f="project"]').click()
    dialog = page.locator('#project-picker')
    dialog.get_by_label(PROJECT_NAME, exact=True).check()
    dialog.get_by_role('button', name='تأیید پروژه').click()
    expect(dialog).to_be_hidden()


def backup(page):
    with page.expect_download() as dl:
        page.locator('#settings-backup').click()
    return json.loads(Path(dl.value.path()).read_text(encoding='utf-8'))


def restore(page, source, approve):
    def confirm(dialog):
        assert dialog.type == 'confirm'
        assert dialog.message == 'این فایل 2 کار دارد. جایگزین کارهای فعلی شود؟'
        dialog.accept() if approve else dialog.dismiss()

    page.once('dialog',confirm)
    with page.expect_file_chooser() as chooser:
        page.locator('#settings-restore').click()
    with page.expect_event('dialog'):
        chooser.value.set_files({
            'name':'weekly-test.json',
            'mimeType':'application/json',
            'buffer':json.dumps(source, ensure_ascii=False).encode('utf-8'),
        })
    page.wait_for_function("document.querySelector('#imp').files.length === 0")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    app = (ROOT / 'index.html').resolve().as_uri()
    page = browser.new_page(timezone_id='Asia/Tehran', viewport={'width':360,'height':640},
                            is_mobile=True, has_touch=True, accept_downloads=True)
    page.clock.set_fixed_time(datetime(2026,12,7,10,tzinfo=TEHRAN))
    page.goto(app)
    project_id = page.evaluate("""name => {
      S.space='work'; S.tasks=[]; S.projects=[];
      const project=createWorkProject(name,null);
      save(); render(); return project.id;
    }""", PROJECT_NAME)
    for second, date in enumerate((TUE, THU), start=1):
        set_draft(page, date, second)
        page.locator('#submit').click()
        expect(page.locator('#ov')).to_be_hidden()
    original = saved(page)
    a, b = original['tasks']
    assert a['id'] != b['id'] and a['title'] == b['title']
    assert [(t['date'],t['time'],t['rep'],t['meta']['project']) for t in (a,b)] == [
        (TUE,'16:30','هر هفته',project_id), (THU,'16:30','هر هفته',project_id),
    ]
    rows = [[a['id'],TUE],[b['id'],THU]]
    assert next_rows(page) == rows
    page.reload()
    assert saved(page) == original
    assert next_rows(page) == rows

    # A true duplicate within the same day/project is still rejected at entry.
    set_draft(page, TUE, 3)
    page.locator('#submit').click()
    expect(page.locator('#toast')).to_have_text('این کار قبلاً با همین روز و ساعت ثبت شده است.')
    assert saved(page) == original
    page.reload()
    page.locator('#menu-btn').click()
    page.locator('#menu-settings').click()
    exported = backup(page)
    assert exported['tasks'] == original['tasks'] and exported['projects'] == original['projects']

    # A disposable copy of a backup with independent completion/skip histories.
    a = {**a, 'doneOn':{TUE:1}}
    b = {**b, 'skippedOn':{'2026-12-17':1}}
    exported['tasks'] = [a,b]
    restore(page, exported, False)
    assert saved(page) == original
    restore(page, exported, True)
    expect(page.locator('#toast')).to_have_text('بازیابی شد.')
    repaired_state = {'tasks':[a,b],'projects':original['projects']}
    assert saved(page) == repaired_state
    page.reload()
    assert saved(page) == repaired_state
    # A later normal save must not prune a record or move its history.
    page.locator('[data-act="addTask"]').first.click()
    page.locator('#draft').fill('ارسال یک گزارش آزمایشی ساعت ۱۴:۰۰')
    page.locator('#submit').click()
    expect(page.locator('#ov')).to_be_hidden()
    page.reload()
    state = saved(page)
    assert len(state['tasks']) == 3 and state['tasks'][:2] == [a,b]
    assert state['projects'] == original['projects']
    print('Same-project Tuesday/Thursday UI, exact duplicate guard, backup, restore, reload and later save passed.')
    browser.close()
