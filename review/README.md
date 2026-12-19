# XORUS · Сравнение экранов

В обоих вариантах открыт один и тот же тестовый профиль исполнителя. «До» — сборка [6ddda98](https://github.com/dsssssz/xorus/tree/6ddda98db85e8201f209d334c1757669df76896f). «После» — тестовая ветка с компактной компоновкой. Все задачи и события созданы на стенде.

Нажми на название варианта под экраном, чтобы посмотреть PNG в исходном размере. В старой версии на телефоне категории шли горизонтально. На компьютере у панели было только одно состояние.

## Телефон · WebKit, 390 × 844, масштаб 2×

### Лента и категории

| До | После |
|---|---|
| ![До](phone-before-feed.png) | ![После](phone-after-feed.png) |

[До](phone-before-feed.png) · [После](phone-after-feed.png)

### Список снизу

| До | После |
|---|---|
| ![До](phone-before-feed.png) | ![После](phone-after-panel.png) |

[До](phone-before-feed.png) · [После](phone-after-panel.png)

### Фильтры

| До | После |
|---|---|
| ![До](phone-before-filters.png) | ![После](phone-after-filters.png) |

[До](phone-before-filters.png) · [После](phone-after-filters.png)

### Услуги

| До | После |
|---|---|
| ![До](phone-before-services.png) | ![После](phone-after-services.png) |

[До](phone-before-services.png) · [После](phone-after-services.png)

### Предложение в чате

| До | После |
|---|---|
| ![До](phone-before-offer.png) | ![После](phone-after-offer.png) |

[До](phone-before-offer.png) · [После](phone-after-offer.png)

### Сделка после спора

| До | После |
|---|---|
| ![До](phone-before-deal.png) | ![После](phone-after-deal.png) |

[До](phone-before-deal.png) · [После](phone-after-deal.png) · [История сделки](phone-after-history.png)

### Обложка и профиль

| До | После |
|---|---|
| ![До](phone-before-profile.png) | ![После](phone-after-profile.png) |

[До](phone-before-profile.png) · [После](phone-after-profile.png)

## Компьютер · Chromium, 1440 × 1000

### Лента и категории

![До · Лента и категории](desktop-before-feed.png)

![После · Лента и категории](desktop-after-feed.png)

[До](desktop-before-feed.png) · [После](desktop-after-feed.png)

### Узкая панель

![До · Узкая панель](desktop-before-feed.png)

![После · Узкая панель](desktop-after-panel.png)

[До](desktop-before-feed.png) · [После](desktop-after-panel.png)

### Фильтры

![До · Фильтры](desktop-before-filters.png)

![После · Фильтры](desktop-after-filters.png)

[До](desktop-before-filters.png) · [После](desktop-after-filters.png)

### Услуги

![До · Услуги](desktop-before-services.png)

![После · Услуги](desktop-after-services.png)

[До](desktop-before-services.png) · [После](desktop-after-services.png)

### Предложение в чате

![До · Предложение в чате](desktop-before-offer.png)

![После · Предложение в чате](desktop-after-offer.png)

[До](desktop-before-offer.png) · [После](desktop-after-offer.png)

### Сделка после спора

![До · Сделка после спора](desktop-before-deal.png)

![После · Сделка после спора](desktop-after-deal.png)

[До](desktop-before-deal.png) · [После](desktop-after-deal.png)

### Обложка и профиль

![До · Обложка и профиль](desktop-before-profile.png)

![После · Обложка и профиль](desktop-after-profile.png)

[До](desktop-before-profile.png) · [После](desktop-after-profile.png)

## Локальный стенд

В корне репозитория с установленным Bun выполни

```sh
bun install --frozen-lockfile
sh scripts/compact-build.sh
bun scripts/compact-demo.ts
```

[Лента](http://127.0.0.1:3494/) · [Предложение](http://127.0.0.1:3494/#/chats/1) · [Сделка](http://127.0.0.1:3494/#/deal/1) · [Профиль](http://127.0.0.1:3494/#/profile) · [Галерея](http://127.0.0.1:3494/review/)

Сборка находится в `.wbuild/docs`. Сервер использует временную базу SQLite в памяти и автоматически открывает тестовый аккаунт. После перезапуска тестовые данные возвращаются в исходное состояние. Для проверки интерфейса используй вымышленные данные.

Для карточки с афишей стенд передаёт поле `coverUrl`. Если этого поля нет или изображение недоступно, карточка занимает всю ширину. Для разделённой выплаты интерфейс читает сумму из события решения модератора. При отсутствии точного итога цена работы остаётся исходной ценой. Проверка разных сумм запускается командой `bun scripts/test-compact.ts`.
