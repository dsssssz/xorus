# XORUS · публикация сайта 20261229-d79671b-prod

Исходный коммит `d79671b57b81b182d40bdc5312afa86e01d2d6cd` объединяет PR #1, #2 и #3. Ветка `release/site-d79671b`. Предыдущий main и точка отката `5bc7b7f1d7621b78bd9d1a2feffd4965ddadfba8`, сборка `202612292130-approved`. Перед выпуском проверено совпадение HTML, JS, CSS и sw.js предыдущего сайта с этой ревизией. Сборка публикует только docs через текущие Pages. Старые ресурсы с хешами сохранены для открытых вкладок. Домен и адрес API прежние.

## Ворота выпуска

Сборка выполнена Bun 1.5 с `BUILD=20261229-d79671b-prod bun --no-env-file scripts/build-web.ts` без переменных стенда. Для сохранения ресурсов предыдущих вкладок в чистой копии после сборки можно вернуть удалённые старые файлы из исходного коммита командой `git ls-files -dz -- docs/assets | git restore --source=HEAD --worktree --pathspec-from-file=- --pathspec-file-nul` при наличии таких файлов. Контрольные суммы относятся к зафиксированным файлам релиза.

Успешны typecheck, сборки сайта и Worker с выключенным тестовым режимом, 29/29 групп check-release, test:rf, verify:rf-backup, check-mixed-feed, e2e:pilot, test-staging и оба прогона e2e-ui. [Команды и границы проверки](UI-PILOT-GATE.md). Тестирование только на синтетике. В docs проверены имена файлов, ссылки на ресурсы, адрес API и отсутствие известных тестовых маркеров и закрытых ключей.

SHA-256 для проверки скачанного сайта

```text
cc7875514ec527aa7467b40d3fee2014bb7bf0a78aeb2e1b329e4dd73e8e2bcd  docs/index.html
49ec09aa82cf7b7b9fccbb8d2bfe950fd9646faa0aae6b95b7d2ffc23ebbefd6  docs/version.json
9621669981a5ff7a81f6f7e552ab2890863b9c0584fdea06b4cd48ff6b4a3250  docs/sw.js
e95766574ec5f18e96ebe1da3758a63bbc676ef625e09564aaea5e2bb9a93762  docs/assets/main-9kw09g5x.js
271c9471a94d446e357bf5fba4f16f12a29ba6649bb4d87cee20fa2e115fca4d  docs/assets/main-hzdk3ge0.css
```

## Проверка и откат

1. После успешного Pages для нужного SHA сверить version.json, meta build, хеши HTML, sw.js и обоих входных ресурсов. Проверить в чистом браузере и обновить открытую вкладку. На публичном API только чтение. Ожидаются registrationOpen=false, demoLogin=false, emailLoginEnabled=false, payments=test, ai.active=false и studio=true. Не отправлять пробные платежи, события, письма и сообщения.
2. При критичной ошибке сайта взять свежий main и проверить, что со времени релиза никто не изменил docs. Если есть новые изменения, остановиться и проверить их отдельно. Создать ветку от текущего main, вернуть только содержимое docs и проверить идентичность дерева. Оставить новые неизменяемые хешированные файлы для открытых вкладок только после проверки их безопасности, если это нужно. Для точного восстановления использовать команды ниже.
3. После проверки обновить main только fast-forward с проверкой ожидаемого HEAD без force. Проверить публикацию Pages и предыдущую версию сайта. Сайтовый откат не меняет сервер или данные.

```bash
set -e
git fetch origin main
git switch -c rollback/site-d79671b origin/main
base=5bc7b7f1d7621b78bd9d1a2feffd4965ddadfba8
git restore --source="$base" --staged --worktree -- docs
git diff --cached --exit-code "$base" -- docs
git diff --cached --stat
git commit -m "Restore XORUS Pages build 202612292130-approved"
test "$(git rev-parse HEAD:docs)" = "$(git rev-parse "$base":docs)"
```

## Сервер

Обновление main запускает проверку API. Публикация Worker выделена в ручной запуск XORUS API с main. Новых миграций схемы в изменениях Worker нет. Серверные исправления не считать выпущенными по одному факту наличия кода в main. Нужны подтверждение действующих привязок DB и PRIV, ALLOWED_ORIGINS, настроек, доступности резервной копии и версии для возврата. Только с достаточными правами использовать существующий update-only процесс с выбором keep. После него проверить фактический деплой и health. Закрытый стенд, регистрация, внешние провайдеры и приглашение пользователей в этот выпуск не входят.
