# Хостинг «ŌKAMI: Эпоха Сёгуната»

Три способа опубликовать игру как полноценный сайт с мультиплеером (HTTP + WebSocket `/ws`) и приглашать друзей по ссылке `?room=...`.

---

## Способ 1 (Рекомендуемый бесплатный — 0 ₽, 2 минуты): Render.com Blueprint

В репозитории уже лежит готовый [`render.yaml`](render.yaml).

1. Зайдите на [render.com](https://render.com) и авторизуйтесь через **GitHub**.
2. Нажмите **New +** → **Blueprint**.
3. Выберите репозиторий `AGEOFEMPIRES` (ветка `main`).
4. Нажмите **Apply** — Render сам установит Node.js 22, соберёт `game/dist` и запустит `game/server/mp-server.mjs`.
5. Через ~2 минуты сайт откроется по адресу:
   `https://okami-age-of-shoguns.onrender.com`
6. Откройте сайт, создайте комнату и отправьте друзьям ссылку-приглашение вида:
   `https://okami-age-of-shoguns.onrender.com/?room=ROOM_ID`

> **Примечание:** На тарифе Free сервер засыпает после 15 минут без игроков; при переходе по ссылке он просыпается за ~30 секунд.

---

## Способ 2 (Любой облачный Docker-хостинг: Koyeb / Railway / Timeweb Cloud Apps / Amvera)

В корне репозитория есть multi-stage [`Dockerfile`](Dockerfile) на `node:22-slim` (порт `7777`, healthcheck `/healthz`).

1. Создайте новый сервис / приложение из GitHub-репозитория `AGEOFEMPIRES`.
2. Выберите тип сборки **Dockerfile** (путь: `Dockerfile` в корне).
3. Убедитесь, что открыт порт `7777` (платформа может сама передать переменную `PORT` — сервер автоматически её подхватит).
4. Запустите деплой и поделитесь выданной ссылкой вида `https://ваш-домен/?room=ROOM_ID`.

---

## Способ 3 (Свой Ubuntu 24.04 VPS ~250 ₽/мес — 24/7 без сна и ~20 мс пинг в СНГ)

Подходит любой чистый сервер на **Ubuntu 24.04 LTS** (Timeweb, Selectel, AEZA, FirstVDS и др.).

### Быстрая установка одной командой

Подключитесь к VPS по SSH и выполните:

```bash
curl -fsSL https://raw.githubusercontent.com/tagiriskaliev18-hash/AGEOFEMPIRES/main/deploy/vps_setup.sh | sudo bash
```

Скрипт сам установит Node.js 22, Caddy 2, настроит UFW (`22/80/443`), склонирует репозиторий в `/opt/okami-shogun`, соберёт игру, создаст systemd-сервис `okami-server` и выведет готовый URL `http://<IP-сервера>`.

### Подключение домена и автоматического HTTPS

Направьте A-запись домена на IP сервера и запустите:

```bash
curl -fsSL https://raw.githubusercontent.com/tagiriskaliev18-hash/AGEOFEMPIRES/main/deploy/vps_setup.sh | sudo DOMAIN=okami.example.com bash
```

Caddy автоматически выпустит и будет продлевать бесплатный SSL-сертификат Let's Encrypt, а игра откроется по `https://okami.example.com`.

### Обновление игры одной командой

```bash
bash /opt/okami-shogun/deploy/update_vps.sh
```
