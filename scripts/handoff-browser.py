from playwright.sync_api import sync_playwright
from pathlib import Path
# Playwright + local Chromium. Run against a fresh instance of scripts/dev-market.ts only.
import sys,os,html
photo=Path(sys.argv[1]).resolve()
assert photo.is_file()

base='http://127.0.0.1:'+str(int(os.getenv('DEMO_PORT','3743')))
shots=Path('.wbuild/shots')
shots.mkdir(exist_ok=True,parents=True)
def shot(a,name):
 a.wait_for_timeout(320)
 a.screenshot(path=str(shots/(name+'.png')))
 print(name,a.evaluate('document.documentElement.scrollWidth'),a.locator('body').inner_text()[:70])
 assert a.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),name
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
 for w in [390,1280,320,375,430,1366]:
  a=b.new_page(viewport=dict(width=w,height=768 if w==1366 else 820),has_touch=w<500,reduced_motion='reduce' if w==320 else 'no-preference')
  a.set_default_timeout(6000)
  a.on('pageerror',lambda e: print('ERROR',str(e)[:160]))
  a.on('response',lambda r:print('BAD',r.status,r.url[:48]) if r.status>=400 else None)
  a.route("https://**",lambda r:r.abort())
  a.goto(base);a.wait_for_timeout(1700)
  mobile=w<=768
  def check(m):
   a.locator('.x-dock' if m else '.feed-controls .discovery-tabs').wait_for()
   assert not a.locator('.feed-controls' if m else '.x-title,.x-rail,.x-dock').count()
   if not m:assert a.locator('.feed-hero h1').inner_text()=='Лента задач'
  check(mobile)
  shot(a,'feed'+str(w))
  if w in [390,1280]:
   a.locator('.finder input').focus()
   shot(a,'focus'+str(w))
  btns=a.locator('.x-rail button' if mobile else '.category-track button')
  btns.nth(3).click()
  field=a.locator('.finder input')
  field.fill('шортс')
  btns.nth(2).focus();a.keyboard.press('Enter')
  assert field.input_value()=='шортс'
  assert btns.nth(2).get_attribute('aria-pressed')=='true'
  if w==390:
   for width in [768,769,1280,390]:
    a.set_viewport_size(dict(width=width,height=820))
    check(width<=768)
    assert field.input_value()=='шортс'
    assert a.locator('.x-rail [aria-pressed=true],.category-track [aria-pressed=true]').first.inner_text()=='Превью и дизайн'
   print('PASS resize')
  field.fill('');btns.first.click()
  a.wait_for_timeout(500)
  a.evaluate("window.scrollTo(0,540)");shot(a,'scroll'+str(w))
  if mobile:print('compact',a.locator('.x-dock').evaluate("e=>e.style.getPropertyValue('--p')"))
  a.goto(base+'/#/services');a.wait_for_timeout(750);shot(a,'services'+str(w))
  assert a.locator('.x-dock').count()==int(mobile)
  a.goto(base+'/#/radar');shot(a,'guest'+str(w))
  a.goto(base+'/#/sites');a.wait_for_timeout(850);shot(a,'sites'+str(w))
  print('PASS',w)
  a.close()

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
 token=p.request.new_context().post(base+'/api/auth/demo',data={'role':'teen14'}).json()['token']
 r=p.request.new_context(extra_http_headers={'Authorization':'Bearer '+token})
 c=r.post(base+'/api/radar/companies',data={'name':'Студия Маяк','city':'Тверь','niche':'Дизайн','notes':'Только для автора'}).json()
 assert c.get('id'),c
 for w in [1280,390,320,375,430]:
  a=b.new_page(viewport=dict(width=w,height=820),has_touch=w<500,reduced_motion='reduce' if w==320 else 'no-preference')
  a.set_default_timeout(4500)
  a.on('pageerror',lambda e: print('ERROR',e.stack[:350]))
  a.on('response',lambda r:print('BAD',r.status,r.url[:54]) if r.status>=400 else None)
  a.route("https://**",lambda r:r.abort())
  a.add_init_script('sessionStorage.setItem("xorus-localonly","'+token+'")')
  a.goto(base+'/#/radar')
  a.wait_for_timeout(1450)
  shot(a,'radar'+str(w))
  btn=lambda v:a.get_by_role('button',name=v,exact=True).first
  btn('Превью Студия Маяк').click()
  a.locator('.xs-scroll').wait_for()
  shot(a,'blank'+str(w))
  if w==1280:
   btn('Текст').click()
   texts=a.locator('.xs-scroll textarea')
   for i,val in enumerate(['Маяк','Предметы с характером','СТУДИЯ • ТВЕРЬ','Проектируем и собираем интерьерные объекты вручную.','Обсудить проект','Мебель на заказ\nДизайн света\nПодбор материалов','Работаем с деревом и камнем.','Написать в студию']):
    texts.nth(i).fill(val)
   btn('Медиа').click()
   a.locator('.x-editor input[type=file]').set_input_files(photo)
   a.locator('.xs-image input').fill('Изображение макета студии')
   btn('Композиция').click()
  else: assert a.locator('.xs-paper').get_by_text('Предметы с характером').count()
  for i in [3,0,1,6,2,7,5,4,0]:
   a.locator('.xs-formats button').nth(i).click()
  if w in [390,1280]:
   a.locator('.xs-formats button').evaluate_all("bs=>[1,6,2,4,0].forEach(i=>bs[i].click())")
   a.wait_for_timeout(410)
   assert a.locator('.xs-formats button').first.get_attribute("aria-pressed")=="true"
  btn('Отменить').click();btn('Повторить').click()
  btn('Телефон').click();btn('Компьютер').click()
  btn('Цвет').click();assert a.locator('.xs-palette button').count()==28
  if w in [390,1280]:
   for i,tab in enumerate(['Цвет','Текст','Медиа']):
    btn(tab).click();shot(a,'inspector'+str(i)+str(w))
  btn('Композиция').click()
  a.wait_for_timeout(1050)
  shot(a,'studio'+str(w))
  assert a.evaluate("document.querySelector('.xs-scroll').scrollWidth<=document.querySelector('.xs-scroll').clientWidth+1")
  btn('Поделиться').click()
  btn('Создать ссылку').click()
  link=a.locator('.xs-version a').first
  link.wait_for()
  client=b.new_page(viewport=dict(width=w,height=820))
  client.goto(link.get_attribute('href'))
  shot(client,'client'+str(w))
  assert not 'Только для автора' in client.locator('body').inner_text()
  assert client.locator('img').first.evaluate('el=>el.naturalWidth')>0
  a.on('dialog',lambda dialog:dialog.accept())
  btn('Отозвать').click()
  a.wait_for_timeout(380)
  assert client.reload().status==410
  client.close()
  for route in ['profile','deals']:
   a.goto(base+'/#/'+route);a.wait_for_timeout(800);shot(a,route+str(w))
  print('PASS',w)
  a.close()

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
 def account(role):
  token=p.request.new_context().post(base+'/api/auth/demo',data={'role':role}).json()['token']
  return token,p.request.new_context(extra_http_headers={'Authorization':'Bearer '+token})
 first,r=account('teen16')
 second,q=account('customer')
 for req,name in [(r,"Север"),(q,"Восток")]:
  c=req.post(base+'/api/radar/companies',data={'name':name,'city':'Омск','niche':'Спорт'})
  assert c.ok,c.status
 def device(token,w,name):
  a=b.new_page(viewport=dict(width=w,height=820),has_touch=w<500)
  a.set_default_timeout(9000)
  a.route("https://**",lambda r:r.abort())
  a.add_init_script('sessionStorage.setItem("xorus-localonly","'+token+'")')
  a.goto(base+'/#/radar')
  a.get_by_role('button',name='Превью '+name,exact=True).first.click()
  a.get_by_role('button',name='Текст',exact=True).first.click()
  a.locator('.xs-scroll textarea').first.wait_for()
  return a
 def status(a,s): a.locator('.xs-operation [role=status]').filter(has_text=s).wait_for()
 title=lambda a:a.locator('.xs-scroll textarea').nth(1)
 a=device(first,1280,'Север')
 d=device(first,390,'Север')
 e=device(second,375,'Восток')
 assert not e.get_by_role("button",name="Превью Север",exact=True).count()
 a.context.set_offline(True)
 title(a).fill('Лыжная школа')
 status(a,'Не удалось')
 a.context.set_offline(False)
 status(a,'Проект сохранён')
 print('PASS offline retry')
 title(d).fill('Устаревший текст')
 status(d,'Конфликт')
 assert title(d).input_value()=='Устаревший текст'
 assert not title(e).input_value()
 newer=device(first,430,'Север')
 assert title(newer).input_value()=='Лыжная школа'
 print('PASS separate profiles, second device, stale write retained locally')

# Screenshot atlas generated from the actual application, outside the public build.
states={'feed':'Лента','focus':'Фокус поиска','scroll':'После прокрутки','services':'Услуги','sites':'Сайты',
 'guest':'Гостевой Радар','radar':'Радар','blank':'Пустой проект','studio':'Композиция','inspector0':'Цвет',
 'inspector1':'Текст','inspector2':'Медиа','client':'Клиентский просмотр','deals':'Сделки','profile':'Профиль'}
out=['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
 '<title>XORUS · Локальная проверка</title><style>body{font:16px system-ui;margin:3vw;background:#f3f4f6}img{width:100%}section{display:grid;grid-template-columns:1280fr 390fr;gap:2vw}a{color:inherit}@media(max-width:750px){section{display:block}}</style>',
 '<h1>XORUS · Тестовые данные</h1>']
for name,title in states.items():
 out.append('<h2>'+html.escape(title)+'</h2><section>')
 for w in [1280,390]:
  file=name+str(w)+'.png'
  out.append(f'<a href="{file}"><img loading="lazy" alt="{title} {w}" src="{file}"></a>')
 out.append('</section>')
(shots/'index.html').write_text(''.join(out))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
 for reduced in [False,True]:
  a=b.new_page(viewport=dict(width=390,height=844),has_touch=True,reduced_motion='reduce' if reduced else 'no-preference')
  a.set_default_timeout(6000)
  a.route("https://**",lambda r:r.abort())
  a.goto(base)
  a.locator('.x-rail button').nth(3).wait_for()
  a.wait_for_timeout(650)
  field=a.locator('.x-dock input')
  dock=a.locator('.x-dock')
  btn=a.locator('.x-rail button')
  for i in [*range(1,btn.count()),0]:
   btn.nth(i).tap()
   label='Поиск задач'+((': '+btn.nth(i).inner_text()) if i else '')
   assert field.get_attribute("aria-label")==field.get_attribute("placeholder")==label
  a.wait_for_timeout(700)
  a.evaluate("window.scrollTo(0,600)");a.wait_for_timeout(300)
  pos=lambda:dock.evaluate("el=>el.style.getPropertyValue('--p')")
  assert pos()=='1'
  a.evaluate("window.scrollTo(0,0)");a.wait_for_timeout(350)
  assert pos()==('1' if reduced else '0')
  btn.evaluate_all("bs=>[2,3,1,4,0,2,3].forEach(i=>bs[i].click())")
  a.wait_for_timeout(200)
  assert field.get_attribute('placeholder')=='Поиск задач: Монтаж'
  if reduced:assert dock.evaluate("el=>el.getAnimations({subtree:true}).length")==0
  a.locator('.x-dock button.filters-button').tap()
  a.locator('.x-dock button[aria-expanded=true]').wait_for()
  a.keyboard.press('Escape')
  print('PASS touch, categories, accessible name, scroll both directions, filters, rapid, reduce',reduced)
  a.close()
