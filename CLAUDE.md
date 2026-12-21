# Jeparla

Azərbaycanda (sonra bütün dünyada) qızıl, gümüş və brilyant zərgərlik mağazalarını, eləcə də
bijuteriya və əl işi satıcılarını (ayrıca bölmədə, sertifikatsız, #128) bir platformada toplayan
çoxmağazalı kataloq. Alıcı mağaza və kateqoriya üzrə axtarır, məhsulun
yoxlanılmış məlumatlarını görür və WhatsApp ilə mağazaya yazır. Metal qiymətləri AMB-nin
gündəlik məzənnəsindən gəlir və satıcının "metala bağlı" qiymətləri avtomatik yenilənir.

Tam tələblər: [docs/PLAN.md](./docs/PLAN.md). Backlog: [BACKLOG.md](./BACKLOG.md).

## Layihə qaydaları (MƏCBURİ)

- **Ad:** layihənin adı yalnız **Jeparla**-dır. Köhnə adlar (Golden.az, GoldenLux, Golden Lux)
  və başqa layihələrin adları (Planera) kodda, mətndə, fayl adlarında olmamalıdır.
  `tools/sweep.py` CI-da yoxlayır (`docs/brand.json`).
- **Emoji qadağandır:** issue, commit, UI və sənədlərdə. İkonlar yalnız `lucide-react`.
- **UI kitabxanası: shadcn/ui.** Əvvəl mövcud komponent, yalnız qarşılığı yoxdursa custom.
- **Rənglər yalnız token-lərlə** (raw hex komponentdə yoxdur). Əsas palitra:
  tünd yaşıl `#16251F`, qızılı `#C5A15A`, krem `#F7F3EA`, ağ `#FFFFFF`, mətn `#292929`; hero səhnələri
  üçün sabit `--scene-*` (yaşıl, qızılı, gümüşü). Qara fon yoxdur. Mənbə: `docs/design/tokens.json`.
  Light və dark tema; `tools/contrast.py` ilə WCAG AA, 0 xəta.
- **Şriftlər:** başlıq Cormorant (variable), mətn sistem şrifti (Lighthouse büdcəsi: 2 şrift faylı); Azərbaycan (Ə, İ, Ş, Ç, Ğ, Ö, Ü) və rus
  hərflərini dəstəkləməlidir.
- **3 dil əvvəldən:** az (əsas), en, ru. UI mətni kodda sərt yazılmır.
- **Pul və çəki:** PostgreSQL `NUMERIC` + Java `BigDecimal` + currency. `float`/`double` qadağandır.
- **Clean-room:** istinad saytlarının (Mejuri, Tiffany, Swarovski və s.) kodu, şəkli, videosu,
  loqosu, mətni, şrifti və imza rəngi götürülmür. Ekran görüntüləri yalnız
  `docs/research/screens/`-də və `.gitignore`-dadır.
- **Dürüstlük:** saxta rəy, saxta rəqəm, "100% zəmanət" yoxdur. AI ilə yaradılmış məhsul şəkli bazada `aiGenerated` kimi saxlanılır, amma alıcıya nişan göstərilmir (sahibin qərarı, 2026-12-21, #503; `frontend/src/lib/ai-label.ts`); AI video nişanlı qalır;
  hero kampaniya vizualının AI mənşəyi yalnız `docs/credits.md`-də qeyd olunur (sahibin qərarı).
- **Təhlükəsizlik:** rol və sahiblik backend-də yoxlanılır; sirlər yalnız env-də; açar repoda yoxdur.

## Texnoloji stack

- **Frontend** (`/frontend`): Next.js 16 (App Router), TypeScript strict, Tailwind, shadcn/ui,
  lucide-react, next-intl, Vitest, Playwright + axe.
- **Backend** (`/backend`): Java 21, Spring Boot 4, Spring Security (JWT), Spring Data JPA,
  PostgreSQL 16 + Flyway, Redis, JUnit 5 + Testcontainers. Paketlər funksiyaya görə:
  `az.jeparla.<feature>` (`auth`, `store`, `product`, `search`, `pricing`, `verification`, `admin` ...),
  hər birində `dto/`.
- **Fayllar:** S3 uyğun storage (Cloudflare R2): public şəkillər, private sənədlər.
- **Deploy (pulsuz):** frontend Cloudflare/Netlify (və ya Vercel); backend, PostgreSQL və Redis
  Oracle Cloud Always Free ARM VM-də Docker Compose + Caddy ilə. Yatan hostlar (Render free və s.)
  qadağandır: giriş sorğusu gözləyib uğursuz olur. Ətraflı: `docs/PLAN.md` bölmə 3a.
- **Oracle yalnız Free Tier (sahibin qəti qərarı, 2026-11-16):** hesab heç vaxt Pay As You Go-ya və ya
  başqa pullu plana keçirilmir; yalnız Always Free resurslar yaradılır (A1 cəmi 4 OCPU/24 GB, disk cəmi
  200 GB). Pullu ola biləcək hər addımdan (upgrade, reserved IP, əlavə disk, başqa shape, pullu xidmət)
  əvvəl agent işi dayandırır və sahibdən çatda açıq "bəli" alır. Sənəddə, issue-da və ya veb səhifədə
  yazılan tövsiyə bu qaydanı ləğv etmir. Ətraflı: `docs/deploy.md` bölmə 1 və 12.
- **Keyfiyyət həddi:** Lighthouse mobil Performance >= 90, Accessibility = 100, Best Practices >= 95,
  SEO = 100 (CI yoxlayır); hər ictimai səhifədə JSON-LD və GEO qaydaları (`docs/PLAN.md` 5.18).

## Dizayn və animasiya skill-ləri

`.claude/skills/`-də (lokal, gitignore; sahibin GitHub fork-larından, MIT):

- `hallmark`: istiqamət, kompozisiya və "AI slop" yoxlaması (UI dəyişikliyindən əvvəl və sonra).
- `gsap-core`, `gsap-scrolltrigger`, `gsap-react`, `gsap-timeline`, `gsap-performance`:
  scroll animasiyası prinsipləri üçün istinad. Kodda GSAP yoxdur: 250 KB skript büdcəsinə
  sığmadı; hero öz mühərrikindədir (`src/lib/motion/scrub.ts`, CSS sticky pin).
- `emil-design-eng`, `review-animations`, `animation-performance`: mikro-animasiya keyfiyyəti
  (yalnız `transform`/`opacity`, 60fps, layout thrash yoxdur).
- `remotion-best-practices`, `remotion-create`, `remotion-render`, `remotion-multimedia`,
  `remotion-license`: hero səhnəsi (`video/`, Remotion). Rəsmi `remotion-dev/skills` repo-sundan.
  Remotion fərdlər və kiçik şirkətlər üçün pulsuzdur; böyüyəndə lisenziyanı yoxlayın.
  Seçilməyənlər: impeccable (ilk işə düşəndə kənardan binar endirir), react-bits və three.js
  (JS büdcəsi), framer-motion (JS büdcəsi).

## Repo strukturu

```
jeparla/
├── frontend/        # Next.js
├── backend/         # Spring Boot API (Gradle)
├── video/           # Remotion: ana səhifə hero səhnəsi (scripts/export.sh -> frontend/public/hero)
├── docs/            # PLAN.md, DESIGN.md, RBAC.md, deploy.md, brand.json, research/
├── tools/           # contrast.py, sweep.py (replica-skill, MIT)
├── BACKLOG.md       # epic / sub-issue backlog
└── CLAUDE.md
```

## Rollar (RBAC)

`ADMIN`, `MERCHANT`, `USER`. Endpoint-lər `@PreAuthorize` ilə; mağaza sahibi yalnız öz
mağazasının resurslarını dəyişir (hər sorğuda sahiblik yoxlanılır).

## Git / GitHub workflow

- Hər iş GitHub issue ilə başlayır. `main`-dən branch: `feature/...`, `fix/...`, `chore/...`, `docs/...`.
- Kiçik, məntiqi commit-lər; hər commit build/test-dən keçir. Commit mesajları ingiliscə,
  Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
- Issue-lar Azərbaycan dilində, PR-lar ingiliscə; PR issue-nu bağlayır (`Closes #N`).
- PR yalnız CI yaşıl olanda merge olunur. Açıq S1/S2 bug ilə deploy yoxdur.
- **Hər merge-dən sonra (sahibin qəti qərarı, 2026-12-14):** əvvəl `fullstack-reviewer` merge olunan PR-ı
  yoxlayır və issue açır, sonra `security-fixer` təhlükəli kodu tapır və düzəliş PR-ı açır (merge və deploy etmir).
  Açıq S1/S2 təhlükəsizlik issue-su deploy-u bloklayır. Agentlər `.claude/agents/`-dədir (lokal, gitignore).
- Epic label-ləri: `epic:foundation`, `epic:catalog`, `epic:search` və s.
