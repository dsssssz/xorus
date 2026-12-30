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
