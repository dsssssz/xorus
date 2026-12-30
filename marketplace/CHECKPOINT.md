## 12.0 Светлая оболочка на согласование

Код `5a0295f29c2757439c66b5dd65406b770a4aba6a`, база `b7fcb089fb1b949ef8c10ab1bdbd7ccb6c963398`. [Три мобильных экрана](screens/ui12/mobile.png) и [источники](DESIGN.md). Для возврата к прежнему виду используйте отдельный checkout базы. Схема и правила доступа не менялись.

Воспроизведение из marketplace с Bun 1.5.0 и локальным Chromium 156.0.8078.79 — `UI_SHOTS=/tmp/xorus-screens bun run test:all`. В отдельной копии корня на том же SHA выполнены `bun run build` и пять команд `bun scripts/test-NAME.ts` из [журнала](test-run.log.txt). Пилот отдаёт HTML, CSS и JS напрямую. Сборка корневого приложения не меняла docs в рабочем дереве.

Слева база, справа кандидат. Состояние подсказки и время могут отличаться.

[Каталог 390](screens/ui12/catalog-390.png) • [Фильтр 375](screens/ui12/filters-375.png) • [Карточка 390](screens/ui12/buy-390.png) • [Чат 390](screens/ui12/dialog-390.png) • [Библиотека 375](screens/ui12/package-library-375.png) • [Каталог 1366](screens/ui12/catalog-1366.png)

Промежуточный запуск 1d3644b выявил потерю фокуса после быстрого закрытия справки X-Ray. Отложенное закрытие больше не перехватывает фокус у следующего элемента. В проверке избранного подтверждены и фокус, и красное заполнение после пробела.

На 320, 375, 390 и 430 px каталог содержит две колонки, на 1366 px три. Минимальный размер измеренных кнопок шапки, навигации, категорий, действий карточки, поля поиска и фильтра 44 px. Контраст на белом по sRGB для текста 18,44:1, вторичного текста 6,13:1, синего 8,15:1, основного действия 12,98:1. Это расчёт токенов, не сертификация WCAG.

Chromium с изменённой шириной окна, синтетические данные и локальный сервер. Проверены ввод, пустой результат, выбор и сброс, тест-драйв на доверенных кадрах, переключение и границы X-Ray, отсутствие превью у загрузок, диалог, передача и повторная выдача. Протестировано увеличение текста каталога до 200%. Физический iPhone, Safari, Firefox, экранный диктор, полный браузерный зум всех страниц и производительность на реальном GPU не проверялись. Оболочка не меняет границы статической проверки или коммерческие ограничения.

## 11.0 Оболочка закрытого пилота

База c91e5725fbac7aab5cafa9d1825618a8f5970e63 сохранена в истории. Изменения ограничены клиентом и тестами интерфейса. Для повторной съёмки запустите `UI_SHOTS=/tmp/xorus-ui bun run test:all` из marketplace. Пары до/после и результаты проверки вынесены в отдельный коммит материалов.
Проверен код `cfd5fe7e7f9e39592aadb06a2ee0076812e80c10`. Bun 1.5.0, Chromium 156.0.8078.79. test:all и пять регрессий завершились с кодом 0. [Сравнение и ограничения](UI.md) · [Журнал](test-run.log.txt)


## 10.0 Закрытие статической приёмки

Проверенный код `b2d6f152b4848a08d29d6e13444e74ec4a428e00`. [Сценарий и границы](README.md) · [Пять блоков](PILOT.md) · [Журнал](test-run.log.txt) · [Паспорта packageVersions](evidence.json).

Bun 1.5.0, Chromium 156.0.8078.79. Все 8 модульных тестов и 65 проверок прошли, multi.js и e2e.js завершились успешно. Пять прежних регрессий вернули 0. Восстановлены 13 лотов, 7 участников, 411 событий и 5 вложений исходников. Проверены исходная подпись, состав и точные байты пакета после восстановления. Проверки доверенной копии XORUS не меняют результаты приложений продавцов.

[Выбор страниц](screens/package-intake.png) → [ошибка цели F3](screens/package-failed.png) → [исправленные условия](screens/package-terms.png) → [библиотека](screens/package-library.png). Версия 1 дала 8/9, версия 2 после замены about.html дала 9/9 только по обязательным применимым контролям. Неизменённый index.html сохранил SHA256. Загрузка каждой страницы отдельно и проверка подписи выполнены на мобильной ширине. Вёрстка библиотеки проверена на 320/375/390/430/1366. В браузерном прогоне 0 внешних запросов и ошибок JS.

Ограничения — только отдельные инертные HTML из разрешённого списка. Реальные приложения, выполнение загрузок, расширенная экспертиза, Safari/iPhone, деньги и публикация исключены. Разработка функционала остановлена. Ниже история.

## 9.8 Контрольная точка закрытого пилота

Проверено на `c60bb246a524e51fe95b8a7690030c8d65714d95`. Следующий коммит содержит только протокол, инструкцию и снимки. [Приёмка пяти блоков](PILOT.md), [мобильный путь](README.md), [лог](test-run.log.txt), [результаты](evidence.json).

Bun 1.5.0 и Chromium 156.0.8078.79. Шесть модульных тестов, 37 проверок, multi.js и E2E пройдены. Восстановленная синтетическая база содержит 11 лотов, 7 участников, 389 событий почты, 3 вложения HTML. Сверены приватный заказ, вложение TXT, старая подпись и исходные байты. На 320/375/390/430/1366 проверялись каталог и тест-драйв. Основная сделка и приватное приглашение проверялись на мобильной ширине 375. Внешних запросов и ошибок JS в браузерном протоколе нет. Пять прежних регрессий вернули 0.

Без merge, публикации, регистрации клиентов, реальной почты, обработки чужих приложений и платежей. Разработка новых функций остановлена. При возобновлении сначала прочитайте раздел решения о выпуске и восстановлении. Физические устройства, полный отказ инфраструктуры и коммерческие права не проверены.

## 8.4 Итог проверки закрытого пилота

Код `a5cdcd086c0a63d5eed122c3ba0ee4400aaa623a`. [Запуск и команды](README.md) · [лог](test-run.log.txt) · [браузер](evidence.json) · [входящие](screens/mail.png) · [ответ во время набора](screens/live.png) · [диалог](screens/dialog.png).

Bun 1.5.0, Chromium 156, ширины 320/375/390/430/1366. В полном test:all проверены отдельные контексты, пауза опроса при синтетическом visibilitychange, автоматическая доставка и прочтение после ручной отметки, сохранение фокуса, текста и выделения, отсутствие дублей и доступа у посторонних. Проверены перезапуск, отзыв Веги без отключения Астры и Студии, повторная выдача, неверный ключ, порча архива и получение исходных байтов после восстановления. Последние две строки лога относятся к отдельной проверке через локальный псевдотерминал и CLI на временной базе. В промежуточном запуске multi.js имя переменной теста повторялось, после переименования пройден полный прогон.

Ограничения сохраняются. Участников создаёт только оператор из фиксированного набора. В чате доступен текст, передачу .txt отложили до отдельной проверки ограничений файлов и их хранения. Рабочая SQLite и прежние копии не зашифрованы. Обновление статуса самого лота остаётся ручным. Скрытие вкладки проверено через браузерное событие, фоновая работа на физическом телефоне не проверялась. Extended без статуса, реальные платежи и публикация исключены.

Ниже история предыдущих проверок.

## 7.6 Итог локальной проверки

Код 3fec3ff15ea2deacfa27578ef4d134ee6a949227. [Инструкция и снимки](README.md) · [протокол](test-run.log.txt) · [браузер](evidence.json). После исправления повторного открытия лота в E2E весь bun run test:all прошёл на Bun 1.5.0, Chromium 156, ширины 320/375/390/430/1366. Скрипты test-stage5-radar-sites, test-handoff, test-market, test-studio и test-rf-server завершились с кодом 0. На физическом iPhone не проверялось.

Остаются операторский вход без самостоятельного восстановления, ручное обновление переписки без вложений, ограниченный статический профиль и план Extended без запуска приложений. До публичного доступа нужны независимые эксперты, проверка прав и личности, защищённая инфраструктура и восстановление, договоры и платёжный контур. Ранее зафиксированные этапы ниже исторические.

# Итерация 6 · поиск, ниши и мобильная навигация

База c75fc9d8a346fc6157072356da21d0c077761c56. Проверенный код 9c715fc45e0bd7bc9a9de4c386423d604634b68d. Изменены только app.js, app.css, index.html и e2e.js. Отдельный коммит сохраняет снимки, документацию и результаты.

В первом прогоне cf0d28e класс иконки совпал с селектором сетки. Тест поиска получил пустой список вместо Grove. Исправлено в 2bfccec. После уточнения отступов и добавления проверки последнего ряда в marketplace повторно запущены bun test intake.test.js и bun run test. Проверены Chromium 320, 375, 390, 430 и 1366 px, клавиатура, размер кнопок навигации, границы области прокрутки и последнего ряда, счётчик фильтров, сортировка и покупка. Физические устройства, Safari и аппаратная безопасная область не проверены. Имитация IME и скрытой вкладки описана ниже.

[Каталог](screens/search-hint.png) · [Ниши](screens/filter-open.png) · [Запись нажатий](screens/dock.gif). GIF записан с локальной страницы Chromium в сенсорной эмуляции 375 × 812. Старые GIF сохранены.

```text
bun test v1.5.0 (9749a871a)

intake.test.js:
(pass) reject active, network, malformed, wrong encoding and oversize [7.05ms]
(pass) structure, link, field, debug and redacted findings [1.93ms]

 2 pass
 0 fail
 16 expect() calls
Ran 2 tests across 1 file. [425.00ms]
$ bun e2e.js
PASS type/delete, exact accessible label, no input or grid writes, focus, caret, blur, synthetic IME and visibility, reduced motion
PASS mobile dock active area, last row clearance, wide search, hidden empty seller profile
PASS responsive sheet, keyboard and focus, Escape, sorting, search, filter and reset, rapid taps, reduced motion
PASS catalogue widths, favourites, comparison
PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence
PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied
PASS static intake, quarantine, consent, manual rejection, new SHA, N/A, private byte delivery
PASS standalone, self-review denied, zero external requests or JS errors, contrast 12.98

```

# Итерация 5 · подсказки поиска

База fbfa8f477c9fd788098ccc03126c0fba79d9dcd4. Проверенный код 07c45b161d49190da96d3c7882f68f2193da57ce. В marketplace выполнены bun test intake.test.js и bun run test. Отдельный коммит фиксирует результаты, снимки и документацию.

[GIF поиска](screens/search-hints.gif) записан из локального Chromium с сенсорной эмуляцией 375 × 812 через Page.startScreencast и FFmpeg. В конце введён запрос Gro. Предыдущий [GIF кнопок](screens/controls.gif) сохранён. В E2E проверены порядок набора и удаления, неизменность значения и карточки до ручного ввода, доступное имя, фокус, позиция курсора, возобновление, смена ниши и reduced motion. Для композиции и скрытия вкладки использованы синтетические события и подмена document.hidden в тестовой странице. Системная IME, физические телефоны и реальный переход приложения в фон не проверялись.

```text
bun test v1.5.0 (9749a871a)

intake.test.js:
(pass) reject active, network, malformed, wrong encoding and oversize [9.87ms]
(pass) structure, link, field, debug and redacted findings [1.75ms]

 2 pass
 0 fail
 16 expect() calls
Ran 2 tests across 1 file. [499.00ms]
$ bun e2e.js
PASS type/delete, exact accessible label, no input or grid writes, focus, caret, blur, synthetic IME and visibility, reduced motion
PASS responsive sheet, keyboard and focus, Escape, sorting, search, filter and reset, rapid taps, reduced motion
PASS catalogue widths, favourites, comparison
PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence
PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied
PASS static intake, quarantine, consent, manual rejection, new SHA, N/A, private byte delivery
PASS standalone, self-review denied, zero external requests or JS errors, contrast 12.98

```

# Итерация 4 · микроинтеракции и выбор ниши

База 20b2149466061ba209ae1aaa82fe43b15e8d90bd. Проверенный код 05cc70169afaf4fa741b9a394fabd53f0220c6e5. Только app.js, app.css и e2e.js. Сервер, правила Verified, лоты и зависимости не менялись. Следующий коммит добавляет результаты и документацию.

В marketplace выполнены bun test intake.test.js и bun run test. Chromium на 320/375/390/430 и 1366 px. Проверены сортировка в обе стороны, поиск, выбор и сброс, возврат фокуса после Escape, Enter, Space, три быстрых клика, aria-pressed, размеры кнопок, отсутствие активных анимаций при reduced motion и прежняя цепочка сделки. Реальные телефоны, другие браузеры и экранные дикторы не проверялись.

[GIF 375 × 812](screens/controls.gif) получен через Chromium DevTools Page.startScreencast и FFmpeg из локального сеанса Playwright с сенсорными нажатиями. В конце зафиксирована открытая карточка. GIF иллюстрирует поведение, частота кадров зависит от захвата. [Снимки и источники идей](README.md).

```text
bun test v1.5.0 (9749a871a)

intake.test.js:
(pass) reject active, network, malformed, wrong encoding and oversize [8.36ms]
(pass) structure, link, field, debug and redacted findings [1.79ms]

 2 pass
 0 fail
 16 expect() calls
Ran 2 tests across 1 file. [423.00ms]
$ bun e2e.js
PASS responsive sheet, keyboard and focus, Escape, sorting, search, filter and reset, rapid taps, reduced motion
PASS catalogue widths, favourites, comparison
PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence
PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied
PASS static intake, quarantine, consent, manual rejection, new SHA, N/A, private byte delivery
PASS standalone, self-review denied, zero external requests or JS errors, contrast 12.98

```

# Итерация 3 · мобильный каталог и паспорт

Проверенный код 814dc098f51448d014630ef5107b227d948671cd. База 9a31cbc4c7e72a751c4d15908345b981bef8a9ee. Изменены интерфейс и браузерный тест. Сервер, проверки, доступ, загрузки и схема хранения не менялись. Следующий коммит фиксирует документы и синтетические результаты.

На 5fb8de8 E2E остановился после спора в ожидании «Скачать HTML». Перенесённый обработчик обновления преждевременно возвращал управление. Исправлено в 814dc09, весь сценарий пройден повторно. Из marketplace запускались bun test intake.test.js и bun run test. Каталог Chromium проверен на ширинах 320, 375, 390, 430, 1366. Путь сделки и проверок — на 375. Полноразмерные снимки используют увеличенную высоту окна. Физические устройства, другие браузеры и прежние продуктовые наборы в этой итерации отдельно не запускались.

[Мобильный путь](README.md) · [Нейтральный экран](screens/303136.png) · [Четыре варианта](screens/options.png) · [Паспорт](screens/private.png)

```text
bun test v1.5.0 (9749a871a)

intake.test.js:
(pass) reject active, network, malformed, wrong encoding and oversize [7.69ms]
(pass) structure, link, field, debug and redacted findings [2.14ms]

 2 pass
 0 fail
 16 expect() calls
Ran 2 tests across 1 file. [443.00ms]
$ bun e2e.js
PASS catalogue widths, favourites, comparison
PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence
PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied
PASS static intake, quarantine, consent, manual rejection, new SHA, N/A, private byte delivery
PASS standalone, self-review denied, zero external requests or JS errors, contrast 12.98

```

# Итерация 2 · Static v1

Тестируемый код 58a1a5ed3e6a07fbc6b7c8ae39cb48399772ca22. Последующий коммит содержит только документацию, снимки и результаты. Предыдущий рабочий снимок 374e0aea65fcdb74d4d3a6ab310394fb6264d7fc. В marketplace выполнить bun install --frozen-lockfile --ignore-scripts, bun test intake.test.js и bun run test. Регресс запускался отдельно из корня как в предыдущем блоке.

Проверены статический отказ на некорректные типы, кодировку, размер, активное содержимое и ресурсы, маскирование, подписи и цели, отсутствие выдачи до передачи, независимый отказ, повторная версия, покрытие, согласие и хэш полученных байтов. В E2E маркетплейс получает только синтетические примеры, браузер не открывает полученные файлы. Снимки длинных страниц сделаны с увеличенной высотой окна при той же ширине. Ограничения прежнего прогона по устройствам, сроку билета и независимой человеческой приёмке сохраняются.

```text
bun test v1.5.0 (9749a871a)

intake.test.js:
(pass) reject active, network, malformed, wrong encoding and oversize [7.83ms]
(pass) structure, link, field, debug and redacted findings [2.36ms]

 2 pass
 0 fail
 16 expect() calls
Ran 2 tests across 1 file. [546.00ms]
$ bun e2e.js
PASS catalogue widths, favourites, comparison
PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence
PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied
PASS static intake, quarantine, consent, manual rejection, new SHA, N/A, private byte delivery
PASS standalone, self-review denied, zero external requests or JS errors, contrast 12.98
stage5-radar-sites 0
handoff 0
market 0
studio 0
rf-server 0

```

## История первой итерации

1. Offline Chromium fixtures, 5 widths. Bun 1.5.0.
2. SQLite state machine, isolated roles, versioned reports and single-use delivery.
3. Catalogue, transfer UI, Standard v1 matrix, optional offline explanation contract.
4. One rating per accepted purchase, complaint review, ink blue CTA.

## #7 · воспроизведение

База f5b318cb237e26c8c667e65c21a83dda5f2cb1ed. Из #6 ce7170fc94e13b02c33fb45f47bce5f6135797ef использованы принципы серверных ролей, выдачи одного собственного файла, привязки к версии, хэшу и сроку. Ветка #6 не сливалась.

Код проверки 5a82aedd3934a3cc3fbb71ffe74fd13c49bd02a4. Из marketplace запустить bun run test. Порт 3819, пустая БД в памяти. Перезаписывает evidence.json и снимки Chromium. Для сборки полосы вариантов с ImageMagick в bash используйте
```sh
montage screens/{704562,276356,635b32,564b80}.png -tile 4x1 -geometry 375x812+5+5 -background '#eee' screens/options.png
```

Локальный XORUS, Chromium 156.0.8078.79, Bun 1.5.0. Каталог проверен на ширинах 320/375/390/430/1366, роли и сделка на 375. Проверка внешних запросов относится к страницам Playwright. В первом запуске тест избранного выбрал сердечко карточки вместо вкладки, 3 !== 1. Исправлен селектор. Первые макеты Grove и Forma переполняли экран, исправлена геометрия. Итоговый лог ниже. На реальных устройствах, в других браузерах, с истечением полных 60 секунд и на Bun 1.4.5 не проверено. Проверена инвалидизация прежнего билета при повторной выдаче.

Регресс из корня после bun install --frozen-lockfile --ignore-scripts. Команды bun scripts/test-NAME.ts для handoff, market, rf-server, stage5-radar-sites и studio. Все пять завершились с кодом 0. Полный набор проекта не запускался.

```text
$ bun e2e.js
PASS catalogue widths, favourites, comparison
PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence
PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied
PASS standalone, self-review denied, zero external requests or JS errors, contrast 12.98
OK mode changes, self-order, self-response, consent
OK stale writes, catalog sizes 0–1000 and cursor deletion
OK local mock only, synthetic sensitive history blocked, ordinary FAQ allowed
OK consult applies budget and deadline before sampling tasks and services
OK production access policy, closed registration, age and contact gates in both modes
OK — services, privacy, consent, comparison, bid, replies, payout, repeat order, activity and safety
RF HTTP, restart, VAPID, WebSocket sync/logout, scheduled backup and restore OK
  [OK] 1. Honest empty state for new Radar account
  [OK] 2. Radar CRUD, filters & DB persistence
  [OK] 3. Strict per-user Radar account isolation (404 on foreign records)
  [OK] 4. Protected preview links: security headers, zero data leak, revoke/expire/forged 404/410, cascade delete
  [OK] 5. Zero auto-mailing or unsolicited messages
  [OK] 6. Sites real catalog empty by default + strict separation of demo examples
  [OK] 7. Sites booking -> unified XORUS deal + 403 permissions + 409 double-booking guard + full escrow & receipt
  [OK] 8. Order listing booking -> deal -> pre-payment cancel reopens listing

PASS test-stage5-radar-sites (8 groups)
OK studio, legacy, isolation, images, 8 formats, conflicts, snapshot, TTL, revoke, deletion
OK pre-studio legacy and chunked copies retain frozen links
OK Worker image adapter, WebP metadata removal and edge preview policy
```

## 7.1 Участники и сессии

Миграция v1. Три постоянных синтетических участника могут независимо переключать покупку и продажу через «Демо». У эксперта и куратора отдельные полномочия. Одноразовые ссылки в .local/access.txt, вход на 30 минут с обменом на сессию до двух часов. Выход отзывает сессию, перезапуск меняет все ссылки. Взяты принципы active/18+ из Studio и сроки сессий из main. Это локальный доступ оператора. Остаются переписка, условия и сроки сделок, каталог, поддержка, восстановление, проверки нескольких сессий.

## 7.2 Входящие

Миграция v2, частные текстовые ветки по лоту и паре участников, квитанции и защита повторной отправки, отдельные системные уведомления. Доступны последние 250 событий. Обновление вручную. Вложений в чат нет. Предыдущий сценарий прошёл с одноразовыми входами. Добавлен тест третьего участника, приватности и выхода. Следующие этапы — фиксация сделки, модерация и поддержка, фильтры и восстановление.

## 7.3 Сделка и поддержка

Зафиксированы условия и SHA, комиссия 0 ₽, подтверждение перед резервом, срок 72 часа от выдачи продавцом, повторная передача через правки, отмена до передачи и симуляция возврата по спору. Клиент сверяет байты. Редактирование метаданных создаёт новую версию, есть архив и отказ с причиной. Одна заявка с ответом куратора на сделку. Сценарий 7.2 с отдельными сессиями и отзывом прошёл. Остаются фильтры, Extended, восстановление и проверка гонок.

## 7.4 Каталог и объём проверки

Расширенные фильтры берут значения из списка. Видны число результатов, права, состав, требования и ограничения. Extended доступен только как план для внешней заявки. E1–E4 не проверены, знак исключён. Реальная локальная проверка учётных записей и сделки относится только к этому пилоту. В 7.3 пройдены вход, приватный диалог, приёмка и ответ на заявку. Дальше отдельная БД, восстановление, гонки, повтор всех тестов.

## 7.5 Восстановление и гонки

storage.js создаёт снимок и восстанавливает в новую директорию. multi.js проверил миграцию, перезапуск, подтверждение хэша после восстановления, отказ при порче, параллельные операции, авторизацию и невозможность публикации Extended. В общем E2E после добавления фильтров не открывалась карточка перед перепиской. Исправлен порядок шагов. Остаётся финальный прогон на точном SHA и отчёт.

## 8.1 Адресный доступ
Вместо access.txt используется operator.js. Изолированный отзыв и повторная выдача проверены в multi.js. Отдельный маршрут mail использует идентификатор сессии.

## 8.2 Зашифрованная копия
Проверено восстановление AES-256-GCM, неверный ключ, порча архива и выдача байтов после восстановления. Ключ вне снимка, БД доступа не копируется.

## 8.3 Живая переписка
Проверка в двух контекстах браузера, пауза скрытой вкладки, доставка и состояние прочтения, сохранение ввода и выделения. Вложения в переписке пока отключены.

## 9.1 Пакет приёмки
Снимок и подпись записываются в транзакции приёмки. multi.js прошёл на синтетике, включая подмену, изоляцию участников, отзыв, истечение по тестовым часам, гонки и восстановление с исходным открытым ключом. Предыдущие сделки без снимка не подписываются задним числом.

## 9.2 Заказ и библиотека
Байты и паспорт закреплены в orders при резерве. Проверена повторная выдача после обрыва, подтверждение SHA отдельно от приёмки, мобильная библиотека, скачивание документа и проверка через receipt.js. Продажа одной копии на лот, без эксклюзивности. Поддержка доступна обеим сторонам с историей.

## 9.3 Версия контроля
Паспорт сохраняет идентификатор матрицы, применимость, обязательность, дату и источник. Текущий срок 30 дней. Жалоба приостанавливает продажу до разбора. Для приложений и чувствительных данных предусмотрены отдельные незавершённые перечни, файлы не исполняются. Тесты переходов входят в итоговый цикл.

## 9.4 Тест-драйв
Проверены два размера снимков, переключение на контакты и выход на пяти ширинах. Показываем только PNG доверенных примеров, внутри sandbox без скриптов или доступа к origin. Загруженный HTML исключён.

## 9.5 Приватные продажи и закрытая регистрация
Адресное приглашение действует 30 минут после модерации, просмотр условий отделён от резерва. Регистрация профиля через operator.js enroll в закрытом диапазоне. Пройдены гонки, отзыв и истечение, изоляция, имитация отказа записи, жалоба и повторное обращение. Перед полным прогоном дополнительно разделены хэши входа и регистрации.

## 9.6 Переписка, квоты и почта
Проверены приватная выдача TXT, ограничения 8 КиБ, контроль SHA, 250+ событий, счётчики, сохранение после восстановления и E2E входа в новый профиль, приглашения и приёмки. Отдельно прошли тесты отключённого контракта Resend на synthetic .invalid без транспорта.

## 9.7 Границы пилота
Повторное скачивание разрешено до конца приёмки даже после получения SHA, затем через библиотеку. Добавлены лимиты, ограниченный журнал для администратора, отказ при несовпадении Origin и тест прерывания отдельного SQLite-писателя. Следующий шаг — полный прогон на этом коде.

## 9.9 Приёмка пакета
Встроена ограниченная поставка site.json, собранная из отдельных HTML. Сохранён путь одиночного файла. Предварительно пройдены тесты статического разбора, ACL и восстановления пакета. Итоговый прогон фиксируется на точном коммите кода.
