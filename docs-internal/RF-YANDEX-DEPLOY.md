# XORUS API в Yandex Cloud

## Подготовка

В регионе ru-central1 создайте ВМ Ubuntu 24.04 с 2 vCPU, 2–4 ГБ RAM, SSD от 20 ГБ и статическим публичным IPv4. Откройте TCP 80 и 443, разрешите SSH только с адресов администраторов. Не публикуйте 8787. Запускайте одну реплику на том. При расчёте памяти учитывайте, что Worker собирает снимок с вложениями в памяти.

Локализация API сама по себе не подтверждает соответствие 152-ФЗ. До запуска проверьте с ответственным за ПДн [ч. 5 ст. 18](https://www.consultant.ru/document/cons_doc_LAW_61801/cbf4e15b7c330f9372e876cdf2bc928bad7950ef/), доступы, логи, сроки хранения и внешние потоки данных, включая Web Push, почту, Telegram, ИИ и платежи. Ограничьте исходящие соединения до согласования интеграций.

Установите Docker из [репозитория Docker для Ubuntu](https://docs.docker.com/engine/install/ubuntu/).

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl jq
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker compose version
```

Перенесите проверенную версию репозитория по SSH. Из корня проекта в Bash выполните `umask 077`, создайте `.env.rf` с правами 600 и замените значения в угловых скобках.

```dotenv
XORUS_API_DOMAIN=api.xoruswork.ru
ALLOWED_ORIGINS=https://xoruswork.ru,https://www.xoruswork.ru
DEMO_LOGIN=0
XORUS_PILOT=1
XORUS_ALLOW_PUBLIC_REGISTRATION=0
PAYMENTS_MODE=test
XORUS_OPERATOR_NAME=<название>
XORUS_OPERATOR_INN=<ИНН>
XORUS_OPERATOR_OGRN=<ОГРН>
XORUS_OPERATOR_ADDRESS=<адрес>
XORUS_SUPPORT_EMAIL=<почта>
XORUS_OWNER_ID=<ID существующего владельца-модератора>
XORUS_KUPOL_RULES_FILE=/data/kupol-rules.json
TG_ALERTS_ENABLED=0
```

Не задавайте ISOLATED_TEST, XORUS_TEST_STAND, SEED_JSON и ADMIN_KEY в продакшене. Для действующего проекта сохраните режим платежей источника. Для live заранее перенесите PAY_PROVIDER_URL, PAY_SHOP_ID, PAY_SECRET_KEY, PAY_WEBHOOK_SECRET и согласуйте переключение вебхуков. При необходимости добавьте RESEND_API_KEY и XORUS_EMAIL_CODE_SECRET, XORUS_TG_TOKEN, XORUS_TG_USERNAME, XORUS_TG_SECRET, TG_ALERT_BOT_TOKEN, TG_ALERT_CHAT_ID, OPENROUTER_API_KEY. Caddy получает только домен. Он передаёт WebSocket и стандартные [заголовки прокси](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy/) и заменяет CF-Connecting-IP. Доверие к этому заголовку допустимо только в закрытой сети Compose.

```bash
rf() { sudo docker compose --env-file .env.rf -f docker-compose.rf.yml "$@"; }
rf build xorus-api
rf run --rm --no-deps -T xorus-api sh -c 'umask 077 && cat > /data/kupol-rules.json' < private/kupol-rules.json
rf run --rm --no-deps -T -v "$PWD/scripts:/app/scripts:ro" xorus-api bun run scripts/rf-backup-verify.ts
```

Ожидайте Block 8 OK. Проверка использует временные базы и синтетические данные. Для нового проекта пропустите перенос.

## Перенос v3 до изменения DNS

1. Сначала отрепетируйте перенос в отдельном проекте Compose с отдельными томами. Проверьте вход владельца и повторную настройку 2FA. Снимок исключает сессии, факторы модераторов, ключи VAPID и часть служебных таблиц. Подписки push придётся создать заново.
2. Перед финальным экспортом остановите запись на источнике, включая фоновые изменения и обработку платежей. Оставьте доступ владельцу для экспорта. Запишите контрольные количества пользователей, задач, операций и суммы балансов. Не запускайте одновременно два активных экземпляра.
3. На защищённой машине в РФ получите снимок со старого API с сеансом владельца после MFA. Следующий блок выполняйте в отдельном Bash с отключённой трассировкой команд. Не передавайте токен в аргументах процессов.

```bash
set -euo pipefail
umask 077
mkdir -p private
read -rsp 'Токен владельца: ' token
oldapi() {
  printf 'Authorization: Bearer %s\n' "$token" |
    curl -fsS -H @- "https://api.xoruswork.ru/api/mod/backups/$1" "${@:2}"
}
oldapi export -H 'Content-Type: application/json' -d '{}' > private/manifest.json
id=$(jq -er '.manifest.backupId' private/manifest.json)
jq -r '.manifest.chunks[].id' private/manifest.json > private/ids
while read -r part; do
  oldapi "$id/chunk/$part" | jq -c '{key:.chunkId,value:.payload}'
done < private/ids > private/parts.jsonl
unset token
jq -s --slurpfile m private/manifest.json '{manifest:$m[0].manifest,chunks:from_entries}' private/parts.jsonl > private/bundle.json
```

4. Перенесите bundle.json по SSH в закрытый каталог ВМ. При остановленном API выполните импорт в пустой том. Команда откажется перезаписывать xorus.sqlite. При ошибке исследуйте причину и повторите на новом томе.

```bash
rf run --rm --no-deps -T xorus-api bun run server/rf-import.ts < private/bundle.json
rf up -d xorus-api
rf exec -T xorus-api bun -e 'console.log(await (await fetch("http://127.0.0.1:8787/api/health")).json())'
rf exec -T xorus-api bun -e 'import {Database} from "bun:sqlite"; const db=new Database("/data/xorus.sqlite",{readonly:true}); for(const t of ["users","tasks","ledger"]) console.log(t,db.query("SELECT COUNT(*) n FROM "+t).get()); console.log(db.query("SELECT test,SUM(amount) total FROM ledger GROUP BY test").all())'
```

Сверьте verifiedChunks, restoredFiles, контрольные количества и суммы с источником. Локальный снимок должен получить localBackupId. При расхождениях не переключайте DNS.

## Переключение и эксплуатация

В Cloudflare DNS задайте A-запись api.xoruswork.ru на статический IPv4 ВМ, **DNS only, серое облако**. Уберите конфликтующие AAAA, CNAME и привязки Worker для этого имени. Проверьте адрес через публичный DNS. Запустите Caddy для автоматического получения сертификата Let's Encrypt.

```bash
rf up -d caddy
rf ps
rf logs --tail=50 caddy
curl -fsS https://api.xoruswork.ru/api/health | jq -e '.ok and .realtime and .kupolRules and (.demoLogin == false) and .paymentsConfigured'
```

Проверьте вход, WebSocket и вебхуки. Открывайте регистрацию только после приёмки. До первой новой записи возможен откат на согласованный источник. После начала записи сначала остановите изменения и выполните сверку данных. Простая смена DNS потеряет новые операции.

Контролируйте свободное место и ночной снимок после 03:00 МСК. Манифесты хранятся 14 дней. Держите отдельную зашифрованную копию томов в РФ вне ВМ, снимайте их согласованно при остановленном API. Регулярно проверяйте восстановление. Удалите временные выгрузки и старые копии Cloudflare по утверждённому регламенту. Не используйте `down -v` для обновления.
