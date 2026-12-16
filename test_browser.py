from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile
import os

CHROMIUM = os.environ.get("CHROMIUM_PATH")
BROWSER_ARGS = {"executable_path": CHROMIUM} if CHROMIUM else {}

def check(condition, message):
    assert condition, message
    print('PASS:', message)

def remote_count(page, ident):
    return page.evaluate("""async id => {const db=await new Promise((ok,no)=>{const r=indexedDB.open('nabokov-singlefile-demo-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});const result=await new Promise((ok,no)=>{let r=db.transaction('remote').objectStore('remote').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});db.close();return result.filter(x=>x.title===id).length}""",ident)

with sync_playwright() as p, tempfile.TemporaryDirectory() as user_data:
    context=p.chromium.launch_persistent_context(user_data,**BROWSER_ARGS,headless=True,viewport={'width':390,'height':844},args=['--no-sandbox'])
    page=context.pages[0]
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function("document.querySelector('#status').textContent.includes('0 wartend')")
    page.evaluate("navigator.serviceWorker.ready")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    page.screenshot(path='/tmp/nabokov-mobile.png')
    context.set_offline(True)
    page.locator('#title').fill('TEST – Offline-Durchstich')
    page.locator('#body').fill('Dieser Text enthält nur Testdaten. Er muss einen Neustart überstehen.')
    page.wait_for_function("document.querySelector('#saved').textContent.includes('Lokal gespeichert')")
    page.close()
    page=context.new_page()
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function("document.querySelector('#title').value==='TEST – Offline-Durchstich'")
    check(page.locator('#body').input_value().startswith('Dieser Text'), 'Offline-Entwurf nach Schließen und Wiederöffnen erhalten')
    page.locator('#finish').click()
    page.wait_for_function("document.querySelector('#status').textContent.includes('1 wartend')")
    check(remote_count(page,'TEST – Offline-Durchstich')==0,'Offline kein Remote-Zettel vorhanden')
    page.close()
    page=context.new_page()
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function("document.querySelector('#status').textContent.includes('1 wartend')")
    check(remote_count(page,'TEST – Offline-Durchstich')==0,'Warteschlange übersteht erneutes Öffnen offline')
    context.set_offline(False)
    page.wait_for_function("document.querySelector('#status').textContent.includes('0 wartend')")
    check(remote_count(page,'TEST – Offline-Durchstich')==1,'Nach Wiederverbindung genau ein simulierter Remote-Zettel')
    page.locator('[data-tab=settings]').click()
    page.locator('#sync').click()
    page.wait_for_timeout(250)
    page.locator('#sync').click()
    page.wait_for_timeout(250)
    check(remote_count(page,'TEST – Offline-Durchstich')==1,'Wiederholte Synchronisation erzeugt keine Dublette')
    page.locator('[data-tab=stats]').click()
    page.wait_for_function("document.querySelector('#total').textContent==='4'")
    check(page.locator('#total').inner_text()=='4','Statistik umfasst drei Beispiele und genau einen Testzettel')
    page.locator('[data-tab=browse]').click()
    page.locator('#search').fill('Offline-Durchstich')
    page.wait_for_function("document.querySelector('#list-count').textContent==='1 Zettel'")
    page.locator('.note').click()
    check('Dieser Text' in page.locator('#detail-body').inner_text(),'Abgelegter Zettel auffindbar und lesbar')
    page.locator('[data-tab=settings]').click()
    page.locator('#profile-name').fill('Flexible Testdatenbank')
    page.locator('#kind-key').fill('Kategorie')
    page.locator('#schema-editor').fill('[{"key":"Kategorie","type":"select","options":["A","B"],"default":"B"}]')
    page.locator('#save-settings').click()
    page.wait_for_function("document.querySelector('#settings-msg').textContent.includes('Profil gespeichert')")
    page.locator('[data-tab=write]').click()
    check(page.locator('[data-field=Kategorie]').input_value()=='B','Felddefinition und Standardwert konfigurierbar')
    check(not errors, f'Keine Browserfehler: {errors}')
    context.close()
    browser=p.chromium.launch(**BROWSER_ARGS,headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844})
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.wait_for_function("document.querySelector('#status').textContent.includes('0 wartend')")
    check(page.locator('#title').is_visible(),'Einzelne HTML-Datei direkt per file:// nutzbar')
    browser.close()
