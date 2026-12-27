# XORUS — Аудит инфраструктуры, чеклист запуска и план отката (Stage 6)

Дата проверки: **26 декабря 2026 (МСК, UTC+3)**  
Режим проверки: строго **read-only** (без изменений на боевом сервере, без тестовых записей в боевую БД).

---

## 1. Аудит домена `xoruswork.ru` (DNS и HTTPS)

### Фактическое состояние на 26.12.2026
| Проверка | Результат | Комментарий |
|---|---|---|
| **NS** | `ns1.reg.ru`, `ns2.reg.ru` | Домен на DNS-серверах REG.RU |
| **A** | `95.163.244.138` | Парковочный сервер REG.RU (`Server: openresty`) |
| **AAAA** | Отсутствует | Нет IPv6-записей |
| **CNAME `www`** | Отсутствует | `www.xoruswork.ru` не настроен |
| **HTTP `http://xoruswork.ru`** | `200 OK` (`openresty`) | Отдаёт парковочную заглушку |
| **HTTPS `https://xoruswork.ru`** | **Ошибка TLS** (`curl: (35) ssl/tls alert handshake failure`) | SSL-сертификат не выпущен |
| **MX** | Отсутствует | Почта на домене не принимается |
| **TXT (SPF / DKIM)** | Отсутствуют | Отправка писем с домена не подтверждена |
| **TXT `_dmarc.xoruswork.ru`** | `"v=DMARC1; p=none;"` | Базовая запись DMARC без политики отклонения |

### Какие DNS-записи нужны перед запуском на домене `xoruswork.ru`
1. **Перевести NS на Cloudflare** (рекомендуется для автоматического HTTPS, защиты от DDoS и маршрутизации `api.xoruswork.ru`) **либо** настроить записи напрямую в REG.RU:
   - **Для фронтенда (GitHub Pages):**
     - `A` `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
     - `CNAME` `www` → `dsssssz.github.io`
     - В настройках репозитория GitHub Pages указать Custom domain `xoruswork.ru` и включить **Enforce HTTPS**.
   - **Для API (Cloudflare Worker):**
     - При переводе зоны в Cloudflare — привязать Custom Domain `api.xoruswork.ru` к Worker `xorus-api`.
2. **Для почты и поддержки (`support@xoruswork.ru` / коды входа по почте через Resend):**
   - Добавить домен `xoruswork.ru` в Resend и прописать выданные записи:
     - `TXT` (SPF) — `v=spf1 include:_spf.resend.com ~all` (или объединённый с почтовым провайдером)
     - `CNAME` / `TXT` (DKIM) — ключи из панели Resend
     - `MX` — для приёма входящих писем поддержки (например, Яндекс 360 / Mail.ru / Cloudflare Email Routing)
     - `TXT` `_dmarc` — усилить до `v=DMARC1; p=quarantine; rua=mailto:support@xoruswork.ru` после проверки доставляемости.

---

## 2. Состояние боевого API (`xorus-api.pitlane-taksimaga.workers.dev`)

Read-only запрос `GET https://xorus-api.pitlane-taksimaga.workers.dev/api/health` на 26.12.2026:
- **HTTP статус:** `200 OK`
- **Ответ:**
  ```json
  {
    "ok": true,
    "version": "1.3.0",
    "errors24h": 0,
    "market": true,
    "registrationOpen": true,
    "demoLogin": true,
    "payments": "test",
    "kupolRules": true,
    "kupolVersion": 4,
    "realtime": true,
    "tgAlerts": true,
    "tg": true,
    "supportEmail": ""
  }
  ```

### Чеклист переключения окружения на боевой запуск
- [ ] Установить `DEMO_LOGIN=0` в продакшене (сейчас `demoLogin: true`).
- [ ] Задать `XORUS_OWNER_ID` (ID единственного личного аккаунта владельца-модератора).
- [ ] Задать `XORUS_SUPPORT_EMAIL=support@xoruswork.ru` и секрет `RESEND_API_KEY` для отправки 6-значных кодов входа по почте.
- [ ] Проверить `XORUS_TG_TOKEN`, `XORUS_TG_USERNAME`, `XORUS_TG_SECRET` (Telegram-уведомления и 2FA модератора).
- [ ] При готовности к включению ИИ: добавить секрет `NVIDIA_API_KEY` и выставить `AI_ENABLED=1` (при `AI_ENABLED=0` платформа работает полностью автономно).
- [ ] После деплоя проверить `GET /api/mod/ops/health` под аккаунтом владельца и создать первый чанковый бэкап `POST /api/mod/backups/export`.

---

## 3. Резервное копирование (>48 МБ) и мониторинг

- **Чанковый бэкап (`worker/src/backup-chunks.ts`, формат `xorus-chunked-v3`):**
  - Таблицы БД и бинарные вложения (`files` + `file_chunks`, включая видео) выгружаются отдельными кусками (по умолчанию 2 МБ, без прежнего лимита 48 МБ на весь снимок).
  - Каждый чанк и каждый бинарный файл защищён контрольной суммой **SHA-256** в манифесте.
  - Восстановление (`POST /api/mod/backups/restore`) проверяет все SHA-256 до изменения БД и отклоняет повреждённый или неполный архив с `422`, не затрагивая рабочие данные; при успехе заменяет БД атомарно в одной транзакции.
- **Мониторинг (`worker/src/monitoring.ts`, `GET /api/mod/ops/health`):**
  - Кольцевой журнал `ops_events` (до 1000 последних событий) фиксирует ошибки `5xx`, статусы бэкапов, финансовые конфликты (попытки двойных оплат/приёмок) и сбои ИИ.
  - Встроенный санитайзер автоматически вырезает токены, `Bearer`, пароли, 6-значные коды, email, телефоны и API-ключи (`nvapi-...`, `re_...`) до записи в БД.

---

## 4. Безопасный план отката (Rollback)

### А. Откат фронтенда (GitHub Pages / `docs/`)
1. Найти последний стабильный коммит:
   ```bash
   git log --oneline -n 10
   ```
2. Сделать безопасный откат без переписывания истории (рекомендуется):
   ```bash
   git revert --no-commit <bad_commit_sha>
   bun run build
   git commit -m "revert: rollback frontend to previous stable release"
   git push origin main
   ```
3. GitHub Pages пересоберёт и опубликует `docs/` за 1–2 минуты. Проверить `/version.json` и главную страницу.

### Б. Откат API (Cloudflare Worker `xorus-api`)
1. Посмотреть историю версий Worker:
   ```bash
   npx wrangler deployments list
   ```
2. Мгновенно откатить Worker на предыдущий стабильный deployment ID:
   ```bash
   npx wrangler rollback <previous_deployment_id>
   ```
3. Проверить `GET https://xorus-api.pitlane-taksimaga.workers.dev/api/health` (`ok: true`, `errors24h: 0`).

### В. Восстановление данных из чанкового бэкапа (при повреждении БД)
1. **Сначала проверить восстановление на изолированном стенде** (`ISOLATED_TEST=1`):
   - Получить список бэкапов: `GET /api/mod/backups`
   - Проверить манифест: `GET /api/mod/backups/<backupId>/manifest`
   - Запустить восстановление на стенде: `POST /api/mod/backups/restore` с `{"backupId":"<backupId>","confirm":"RESTORE"}`.
   - Убедиться в `restoredRows`, `restoredFiles`, `verifiedChunks` и прогнать smoke-проверку.
2. Только после успешной проверки на изолированном стенде выполнять перенос на целевой экземпляр.

## Разделение staging и production

- Локально после `bun run build` запусти `bun run dev:staging` и открой `http://127.0.0.1:3487`. Данные живут в памяти до остановки процесса.
- Для облачного стенда используй Wrangler 4 с автоматическим созданием KV и `bun run deploy:api:staging`. Цель — только `xorus-api-staging`, собственные SQLite DO и KV PRIV. Задай отдельные тестовые правила kupol-rules, SEED_JSON, владельца и секреты. Проверь ALLOWED_ORIGINS перед запуском. Используй только вымышленные данные и тестовые платежи.
- Production — `xorus-api`, отдельный процесс через `scripts/deploy-worker.ts`. Не переноси в production привязки, секреты, демовход и флаги стенда. До запуска проверь XORUS_OWNER_ID и роли команды.
- В пилоте без демовхода сделки учитываются при наличии реальной проводки. Знаменатель завершений и полных возвратов — сумма paid, refunded, split и cancelled_after_pay. Жалобы считаются по делам report и task_report.

## Подключение live-провайдера за 5 минут

1. Проверь совместимость шлюза в песочнице. Worker отправляет JSON на `POST /payments`, `/payments/{id}/capture`, `/refunds` и `/payouts` с Basic Auth и `Idempotency-Key`. Суммы в целых рублях. Для оплаты шлюз удерживает `amount + fee`, для выплаты перечисляет `amount` после вычета комиссии. Ответ содержит `id` и `status` (`pending`, `succeeded`, `canceled` или `failed`). Событие `payment.succeeded` означает, что средства уже обеспечены. Для другого протокола нужен совместимый шлюз.
2. В целевом окружении Worker задай четыре секрета через интерактивный ввод. Для `PAY_PROVIDER_URL` используй базовый HTTPS-адрес шлюза.

   ```sh
   wrangler secret put PAY_PROVIDER_URL
   wrangler secret put PAY_SHOP_ID
   wrangler secret put PAY_SECRET_KEY
   wrangler secret put PAY_WEBHOOK_SECRET
   ```

3. В кабинете провайдера укажи `https://xorus-api.pitlane-taksimaga.workers.dev/api/payments/webhook`. Подпись в `X-Payment-Signature` — HMAC-SHA256 исходного тела запроса с ключом `PAY_WEBHOOK_SECRET` в hex. Допустим префикс `sha256=`.
4. Закрой тестовые сделки и проверь остатки. Установи `PAYMENTS_MODE=live` в переменных целевого Worker и примени конфигурацию. По умолчанию действует `test`.
5. Проверь `GET /api/health` на `payments: "live"` и `paymentsConfigured: true`. Это проверка наличия настроек. С подтверждённым входом владельца или арбитра открой `GET /api/mod/finance/reconcile`, проверь `escrowDiffRub`, ожидающие операции и резерв. При ошибке выплаты или возврата сверь выписку с провайдером до повторного перечисления.
