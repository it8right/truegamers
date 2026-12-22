# Explore Index

Read before any broad search. Last write wins. Rebuild: bash scripts/reindex.sh
Validate:  bash scripts/verify.sh

## Absent — proven not to exist

Answer is no. Stop searching; do not retry synonyms.

LANGAME auto-credit API :: ABSENT :: bot :: admin-manual ledger only in v1
gh and railway CLIs :: ABSENT :: PATH :: deploy scripts use git push and Railway GraphQL

## Regions — a concept lives here

Open the directory; already narrowed.

landing page :: REGION :: site :: eight-slide static club page
phone landing shell :: REGION :: site :: mobile.css and mobile.js under 700px
local dev tools :: REGION :: tools :: static server and tunnel
old site copies :: REGION :: backups :: frozen snapshots, do not edit
telegram bot v2 :: REGION :: bot :: FastAPI Aiogram React Mini App Postgres Redis
legacy bot mvp :: REGION :: bot/legacy :: SQLite + static webapp archive
product concept :: REGION :: docs/CONCEPT.md :: architecture antifraud LANGAME admin credit
carousel drag :: REGION :: site :: ui3d trackDrag plus z and g layout
deploy scripts :: REGION :: deploy :: pages railway check without browser

## Rules — how this repo works

Follow it before writing code here.

asset cache bust :: RULE :: site/index.html :: bump ?v= on the css or js you edit
edit live tree only :: RULE :: site and bot :: backups are frozen, never the source
promo credit flow :: RULE :: bot :: activation creates pending; admin marks credited after LANGAME
manual phone register :: RULE :: bot :: Mini App registration takes a typed LANGAME phone and accepted abuse rules
hidden promo voucher :: RULE :: bot :: guest sees bonus amount and ticket, never the promo code
admin miniapp desk :: RULE :: bot/apps/api/routes/admin.py :: claims search bans promo toggle via initData
ban requires reason :: RULE :: bot :: admin ban opens a reason modal and API rejects empty reason
miniapp only surface :: RULE :: bot :: guest and admin actions live in Mini App; bot only opens it
bot guard captcha :: RULE :: bot/shared/security/guard.py :: register activate recover need query_id captcha rate limit
channel start :: RULE :: bot/apps/tg :: channel button is t.me start code_ not startapp
carousel wrap snap :: RULE :: site/ui3d.js :: offsets wrap or release flies the row
desktop stays put :: RULE :: site :: phone rules live only in mobile.css and mobile.js
map fit floor :: RULE :: site/ui3d.js :: refit must scale below 0.3 or the phone map clips
deploy needs clean main :: RULE :: deploy :: scripts refuse dirty tree and do not commit

## Real paths — repo map missed these

Read the file.

font faces :: REAL :: site/fonts/fonts.css :: local faces, outside the symbol map
landing markup :: REAL :: site/index.html :: slide markup, outside the symbol map
landing styles :: REAL :: site/style.css :: layout and slides, outside the symbol map
phone styles :: REAL :: site/mobile.css :: compressed phone shell, hidden on desktop
phone script :: REAL :: site/mobile.js :: dock prices accordion, phone width only
pages workflow :: REAL :: .github/workflows/pages.yml :: builds Mini App and publishes site
railway api config :: REAL :: bot/railway.api.json :: uvicorn start and healthcheck
railway bot config :: REAL :: bot/railway.bot.json :: python -m apps.tg.main
activate endpoint :: REAL :: bot/apps/api/routes/activate.py :: antifraud + pending claim
admin launcher :: REAL :: bot/apps/tg/handlers/admin.py :: /admin only opens Mini App
miniapp ui :: REAL :: bot/miniapp/src/App.tsx :: register cabinet vouchers admin console
recovery queue :: REAL :: bot/apps/api/routes/admin.py :: Mini App recoveries approve or reject
channel card :: REAL :: bot/assets/channel-card.png :: square brand photo for posts

---
entries: journalled after miniapp-only admin and bot guard
cap: 40 per bucket
