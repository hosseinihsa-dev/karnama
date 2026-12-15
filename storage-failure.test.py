"""Run with Python Playwright and its Chromium, or set CHROMIUM_PATH."""
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


def snapshot(page):
    return page.evaluate("""() => ({
      tasks: JSON.stringify(S.tasks), projects: JSON.stringify(S.projects),
      stored: localStorage.getItem('karnama.v1')
    })""")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page()
    page.add_init_script("""const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (window.failWrite && key === 'karnama.v1')
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return write.call(this, key, value);
      }""")
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.evaluate('S.tasks=[]; S.projects=[]; save()')
    page.evaluate('openSheet()')
    draft = page.locator('#draft')
    submit = page.locator('#submit')
    draft.fill('فردا گزارش را بنویسم')
    page.locator('[data-f="project"]').click()
    page.locator('[name="project-root"][value="new"]').check()
    page.locator('#project-name').fill('آزمون')
    confirm = page.locator('#project-picker [type="submit"]')
    before = snapshot(page)
    page.evaluate('window.failWrite = true')
    confirm.click()
    assert snapshot(page) == before
    assert page.locator('#project-error').is_visible()
    assert page.locator('#project-name').input_value() == 'آزمون'
    # Permit the project write and fail the immediately following task write.
    page.evaluate("""() => {
      const write = Storage.prototype.setItem;
      window.failWrite = false;
      Storage.prototype.setItem = function(key, value) {
        const result = write.call(this, key, value);
        if (key === 'karnama.v1') window.failWrite = true;
        return result;
      };
    }""")
    confirm.click()
    for editing in (False, True):
        before = snapshot(page)
        assert json.loads(before['tasks']) == json.loads(before['stored'])['tasks']
        if editing:
            page.evaluate('openSheet(S.tasks.at(-1).id)')
            draft.fill('فردا گزارش نهایی را بنویسم')
        else:
            assert json.loads(before['tasks']) == []
        settings = page.evaluate('JSON.stringify([S.pv, S.edit, S.sheetProject])')
        note = draft.input_value()
        submit.click()
        assert snapshot(page) == before
        assert 'ذخیره انجام نشد' in page.locator('#toast').inner_text()
        assert draft.is_visible() and draft.input_value() == note
        assert page.evaluate('JSON.stringify([S.pv, S.edit, S.sheetProject])') == settings
        page.evaluate('window.failWrite = false')
        submit.click()
        assert not draft.is_visible()
        page.reload()
        tasks = json.loads(snapshot(page)['tasks'])
        expected_title = 'فردا گزارش نهایی را بنویسم' if editing else 'گزارش را بنویسم'
        assert len(tasks) == 1 and tasks[0]['title'] == expected_title and tasks[0]['note'] == ''
        if editing:
            assert tasks[0]['id'] == task_id
        task_id = tasks[0]['id']
        page.evaluate('window.failWrite = true')
    before = snapshot(page)
    advisor_note = 'فردا کتاب را بخرم'
    assert page.evaluate("note => addTaskFromAdvisor(note, S.projects[0].id)", advisor_note) is None
    assert snapshot(page) == before
    page.evaluate("window.failWrite = false")
    page.evaluate("note => addTaskFromAdvisor(note, S.projects[0].id)", advisor_note)
    page.reload()
    assert sum(t['note'] == advisor_note for t in json.loads(snapshot(page)['tasks'])) == 1
    # Clear the detected project explicitly, then retry a failed quick capture.
    page.evaluate('openSheet()')
    draft.fill('در پروژه آزمون خرید نان')
    project = page.locator('[data-f="project"]')
    assert project.inner_text().strip() == 'آزمون'
    project.click()
    page.locator('[value="none"]').check()
    confirm.click()
    before = snapshot(page)
    page.evaluate('window.failWrite = true')
    submit.click()
    assert snapshot(page) == before and draft.is_visible()
    assert project.inner_text().strip() == 'بدون پروژه'
    page.evaluate('window.failWrite = false')
    submit.click()
    page.reload()
    page.locator('#menu-btn').click()
    page.locator('#menu-tasks').click()
    page.locator('[data-act="taskMode"][data-v="all"]').click()
    unassigned_id = page.evaluate('S.tasks.at(-1).id')
    edit = page.locator(f'[data-act="edit"][data-id="{unassigned_id}"]')
    assert edit.is_visible()
    edit.click()
    assert project.inner_text().strip() == 'بدون پروژه'
    project.click()
    page.locator('[name="project-root"][value="0"]').check()
    confirm.click()
    submit.click()
    page.reload()
    tasks = json.loads(snapshot(page)['tasks'])
    assert len(tasks) == 3 and len(json.loads(snapshot(page)['projects'])) == 1
    assert tasks[-1]['meta']['project'] == tasks[0]['meta']['project']
    browser.close()
