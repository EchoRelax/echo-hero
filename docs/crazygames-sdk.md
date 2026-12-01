# Публикация на CrazyGames

Для первой подачи используйте сборку Basic Launch. Она стартует на английском при отсутствии сохранённого выбора языка и хранит прогресс в `localStorage`. Для проверки интеграции SDK v3 есть отдельная сборка.

## Сборки

- `npm run build` — автономная сборка в `dist`, без загрузки SDK из сети.
- `./tools/package_crazygames.ps1` создаёт `EchoHunt-CrazyGames-Basic-*.zip` в `releases`.
- `./tools/package_crazygames.ps1 -WithSdk` создаёт `EchoHunt-CrazyGames-SDK-*.zip`.
- `npm run build:crazygames:basic` и `npm run preview:crazygames:basic` собирают и показывают Basic Launch из `dist-crazygames-basic`.
- `npm run build:crazygames` и `npm run preview:crazygames` собирают и показывают SDK-вариант из `dist-crazygames`. `npm run dev:crazygames` запускает его в режиме разработки.

В архиве CrazyGames `index.html` находится непосредственно в корне. Windows-запускатель из playtest-архива в него не входит. Пути к игровым ресурсам в собранном HTML/CSS/JS относительные.

## Загрузка в Developer Portal

1. Открыть [Developer Portal](https://developer.crazygames.com/) и загрузить `EchoHunt-CrazyGames-Basic-*.zip` как HTML5-сборку. Если тестируете SDK-вариант, выбрать для него **Yes, using the Data Module from the CrazyGames SDK**.
2. В Preview проверить запуск и сохранение после перезагрузки. Для SDK-варианта дополнительно проверить гостя, вход в аккаунт и синхронизацию на втором устройстве. Для мобильной публикации проверить джойстик, меню, безопасные области экрана и производительность на реальном устройстве.
3. Добавить английские описание и управление, три обложки (1920×1080, 800×1200, 800×800) и два видео без звука (16:9 и 2:3, до 20 секунд и 50 МБ каждое). [Требования к обложкам и видео](https://docs.crazygames.com/requirements/game-covers/).

**Basic Launch.** SDK опционален, реклама отключена. Без SDK вся распакованная сборка должна укладываться в 50 МБ. Порог для допуска на мобильную главную составляет 20 МБ. Площадка проверяет английский язык, читаемость в iframe, работу в Chrome и Edge и соответствие PEGI 12. [Этапы запуска](https://docs.crazygames.com/requirements/intro/) · [Технические требования](https://docs.crazygames.com/requirements/technical/) · [Требования к игре](https://docs.crazygames.com/requirements/gameplay/).

**Full Launch.** SDK обязателен. Для игры с прогрессом нужно облачное сохранение. Вход в игру должен быть прямым или занимать максимум один клик, если прямой вход невозможен. Рекламные показы (`midgame` и `rewarded`) интегрированы через `SDK.ad.requestAd()`. [Требования к аккаунтам](https://docs.crazygames.com/requirements/account-integration/) · [Требования к рекламе](https://docs.crazygames.com/requirements/ads/).

### Текст карточки на английском

**Description**

Hunt monsters, haul gold back to camp, and upgrade your hunter in this 3D action RPG. Attacks are automatic, so focus on positioning and dodging. Defeat bosses to earn runes, then venture through the rift to face the Frost Yeti.

**Controls**

Move with WASD or the arrow keys. Use the mouse to open menus. On touchscreens, drag the on-screen joystick and tap the menu buttons. Your hunter attacks nearby enemies automatically.

## Жизненный цикл SDK v3

Интеграция находится в `src/platform/CrazyGames.ts`. Сборка с SDK загружает его с официального CDN. До создания игры ожидается `SDK.init()` и готовность Data-модуля.

После инициализации перед загрузкой моделей вызывается `loadingStart()`. `loadingStop()` вызывается после создания мира и UI, перед первым `gameplayStart()`.

Меню, пауза, смерть и победа переводят SDK в `gameplayStop()`. Продолжение и возрождение вызывают `gameplayStart()`. Повторные события одного состояния отсекаются. При потере фокуса локальная симуляция, ввод, звук и таймер останавливаются отдельно: события фокуса площадка учитывает сама.

Победы над боссами вызывают `happytime()`. При загрузке и победах `reportGameCompletedPercentage()` сообщает долю побеждённых боссов, включая Frost Yeti (0%, 25%, 50%, 75%, 100%).

## Сохранения и звук

На SDK-площадке прогресс и настройки используют только `SDK.data`. Если сохранения ещё нет, прежние ключи `echo-hunt-progress` и `echo-hunt-settings` переносятся из localStorage один раз. Существующие данные площадки имеют приоритет. Маркер миграции сохраняется после сброса игры, чтобы старое локальное сохранение не восстановилось повторно.

Ошибка инициализации или первоначального чтения Data останавливает запуск до создания персонажа. Ошибка записи показывает недоступность сохранения; переключения на устаревшую локальную копию нет. При входе в аккаунт запись старого гостевого сеанса блокируется до автоматической перезагрузки SDK.

`game.settings.muteAudio` и его listener временно выключают звук независимо от пользовательского переключателя. Настройка игрока при этом не перезаписывается. Первый язык выбирается по locale площадки, если игрок ещё не сохранил выбор RU/EN.

## Реклама (`SDK.ad`)

Рекламные кнопки показываются только когда `SDK.ad.requestAd` доступен (в Basic Launch и автономной сборке они скрыты). На время запроса и показа рекламы интерфейс блокируется оверлеем, звук приглушается, а SDK переводится в `gameplayStop()`. После `adFinished` или `adError` управление и звук восстанавливаются; при `adError` награда не выдаётся и показывается уведомление о недоступности рекламы.

- **Смерть героя (`Hunter fallen`):**
  - Кнопка **«Воскреснуть здесь» / «Revive here»** (`rewarded`) — возрождает героя на месте гибели с полным здоровьем и кратковременной защитой (2,5 с), сохраняя переносимый груз и прогресс боя.
  - Обычная кнопка **«Возродиться» / «Respawn»** (`midgame`) — запрашивает midgame-рекламу перед возвратом в лагерь (частоту показов контролирует сам SDK). При первом запуске игры реклама не запрашивается.
- **Бесплатное улучшение (`Upgrades`):** если на улучшение не хватает золота, кнопка покупки превращается в кнопку **«Беспл.» / «Free»** (`rewarded`), позволяющую получить +1 ранг бесплатно после просмотра рекламы.
- **Буст ×2 к золоту и опыту (`HUD`):** кнопка **2×** в правом верхнем углу (`rewarded`) активирует удвоение получаемого золота и опыта на 3 минуты активной игры (таймер сохраняется в `SDK.data` и приостанавливается в меню).

## Проверка

При запущенном `npm run dev:crazygames` на порту 5173 команда `node tools/check_crazygames.mjs` проверяет порядок событий, приоритет данных, миграцию, сброс, ошибки хранения, звук, смену аккаунта, рекламные сценарии (`rewarded`/`midgame`, ошибки показа, скрытие в отключённой среде) и отключённую среду через подмену SDK. Проверка в Preview и облачная синхронизация на реальных аккаунтах выполняются отдельно.

Официальные источники:

- https://docs.crazygames.com/sdk/intro/
- https://docs.crazygames.com/sdk/game/
- https://docs.crazygames.com/sdk/data/
- https://docs.crazygames.com/sdk/user/
- https://docs.crazygames.com/requirements/technical/
