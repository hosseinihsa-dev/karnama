"""Check that choosing a project never scrolls either save action out of reach."""
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def stored_tasks(page):
    return json.loads(page.evaluate("localStorage.getItem('karnama.v1')"))['tasks']


def expect_tappable(button):
    # Playwright's click auto-scrolls, so check the actual on-screen target first.
    assert button.evaluate("""button => {
      const r = button.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight &&
        button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }"""), f'{button.inner_text()} is not reachable without scrolling'


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for width, height, child_count in [(320, 480, 0), (360, 640, 8), (393, 852, 8), (1280, 800, 8)]:
        page = browser.new_page(viewport={'width': width, 'height': height},
                                is_mobile=width < 500, has_touch=width < 500,
                                reduced_motion='reduce')
        page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
        parent, child = page.evaluate("""count => {
          S.tasks = []; S.projects = [];
          const root = createWorkProject('هماهنگی تیم برای انتشار نسخهٔ تازه', null);
          let child = null;
          for (let i = 1; i <= count; i++) child = createWorkProject('زیرپروژهٔ ' + i, root.id);
          save(); render();
          return [root, child];
        }""", child_count)

        page.locator('[data-act="addTask"]').first.click()
        page.locator('#draft').fill('ساعت ۱۶:۳۰ گزارش ارسال شود')
        project = page.locator('[data-f="project"]')
        expect(project).to_have_text('بدون پروژه')
        save_task = page.locator('#submit')
        save_task.click()
        expect(page.locator('#ov')).to_be_hidden()
        page.reload()
        [original] = stored_tasks(page)
        assert not original['meta'].get('project')

        page.locator('#menu-btn').click()
        page.locator('#menu-categories').click()
        group = page.locator('.project-group').filter(has=page.get_by_text('بدون پروژه', exact=True))
        group.locator('summary').click()
        group.locator('[data-act="edit"]').click()
        expect(project).to_have_text('بدون پروژه')

        dialog = page.locator('#project-picker')
        confirm = dialog.get_by_role('button', name='تأیید پروژه')
        root_option = dialog.get_by_label(parent['name'], exact=True)
        project.click()
        root_option.check()
        expect_tappable(confirm)
        dialog.get_by_role('button', name='انصراف').click()
        expect(project).to_have_text('بدون پروژه')
        assert stored_tasks(page) == [original]

        project.click()
        root_option.check()
        expect_tappable(confirm)
        destination = child or parent
        if child:
            dialog.get_by_label(child['name'], exact=True).check()
            expect_tappable(confirm)
        confirm.click()
        expect(dialog).to_be_hidden()
        expect(project).to_have_text(destination['name'])
        assert stored_tasks(page) == [original], 'Choosing a project must not save the task yet'

        expect(save_task).to_have_class('on')
        # Let the sheet's entrance animation settle even if reduced motion isn't supported.
        expect(save_task).to_be_in_viewport(ratio=1)
        expect_tappable(save_task)
        save_task.click()
        expect(page.locator('#ov')).to_be_hidden()
        page.reload()
        [updated] = stored_tasks(page)
        assert updated['meta']['project'] == destination['id']
        for field in ('id', 'title', 'note', 'date', 'time', 'rep', 'done'):
            assert updated[field] == original[field], field

        page.locator('#menu-btn').click()
        page.locator('#menu-categories').click()
        expect(page.get_by_text('بدون پروژه', exact=True)).to_have_count(0)
        page.locator('summary').get_by_text(parent['name'], exact=True).click()
        if child:
            page.locator('summary').get_by_text(child['name'], exact=True).click()
        expect(page.locator('[data-act="edit"]').get_by_text(original['title'], exact=True)).to_be_visible()
        page.close()
        print(f'{width}×{height}: project confirmation, cancellation and save passed')
    browser.close()
