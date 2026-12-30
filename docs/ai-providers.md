# AI provayderləri: necə qoşulur

Jeparla AI funksiyalarının kodu provayderdən asılı deyil. Repoda **heç bir açar yoxdur** və heç bir ödənişli API
standart olaraq çağırılmır (sahibin qərarı, 2026-11-14). Tək real provayder kodu Google Gemini-dir (#313, sahibin
qərarı, 2026-11-23): o da açar, `JEPARLA_AI_IMAGE_PROVIDER=gemini` və sıfırdan böyük aylıq limit olmadan işə
düşmür. Hər funksiya interfeys arxasındadır və standart olaraq söndürülüb: UI və API açıq şəkildə "qoşulmayıb"
deyir, heç vaxt nümunə və ya saxta nəticə göstərmir.

| Funksiya | Issue | Interfeys | Seçim (env) | Standart |
| --- | --- | --- | --- | --- |
| AI Studio: studiya şəkli, model üzərində görünüş | #55, #121, #130, #313 | `az.jeparla.ai.provider.ImageGenerationProvider` | `JEPARLA_AI_IMAGE_PROVIDER` (`none`, `gemini`) | `none` |

Sonrakı PR-lar bu cədvələ öz interfeyslərini əlavə edir (şəkillə axtarış #163, studiya görünüşü #119).

## AI Studio (#55)

### Necə işləyir

1. Satıcı `/merchant/products/[id]/ai-studio`-da orijinal şəkli və növü (`AI_PHOTOSHOOT`, `VIRTUAL_TRY_ON`)
   seçir: `POST /api/v1/merchant/ai/jobs`. Tapşırıq `QUEUED` olur, mağazanın gündəlik kvotasından bir yer gedir.
2. `AiJobWorker` (hər 15 san.) növbədən ən köhnə tapşırığı `FOR UPDATE SKIP LOCKED` ilə götürür, aylıq xərc
   limitini yoxlayır (advisory lock altında), `ai_job_attempts`-ə cəhd yazır və provayderi **tranzaksiyadan
   kənarda** çağırır.
3. Nəticə magic-number ilə yoxlanılır (JPEG, PNG, WebP; 15 MB, 12000 px) və **private** bucket-ə
   (`ai/<store>/<product>/<uuid>.<ext>`) yazılır. Tapşırıq `REVIEW_REQUIRED` olur; satıcı nəticəni qısa
   ömürlü private URL ilə görür.
4. Satıcı təsdiqləyəndə (`/approve`) fayl public bucket-ə köçürülür və məhsula **yeni** şəkil kimi
   `aiGenerated=true` ilə, orijinal şəkillərdən sonra əlavə olunur (satıcı sıranı dəyişə bilər, #507; alıcıya nişan göstərilmir, #503). APPROVED məhsul
   yenidən moderasiyaya gedir. Rədd (`/reject`) və silmə (`DELETE`) private faylları silir.

Orijinal şəkil heç vaxt dəyişmir; AI şəkildən yeni AI şəkil yaratmaq olmur (`ai.source_ai_generated`).

### Limitlər

- `ai-job-account`: hesab başına saatda 30 sorğu (rate limit).
- `JEPARLA_AI_DAILY_JOBS_PER_STORE` (10): mağaza başına gündəlik tapşırıq və təkrar cəhd, Bakı vaxtı ilə.
- `jeparla.ai.max-attempts` (3): bir tapşırığın cəhd sayı. Provayder rədd edibsə (`ai.provider_refused`) və ya
  orijinal şəkil silinibsə təkrar cəhd yoxdur. Heç bir tapşırıq özünü yenidən növbəyə salmır.
- `JEPARLA_AI_MONTHLY_COST_LIMIT` (`0`): bütün mağazalar üçün aylıq **sərt** xərc limiti
  (`JEPARLA_AI_COST_CURRENCY`, standart USD). `0` olanda provayder qoşulsa da heç nə işə düşmür: büdcəni
  sahib açıq təyin edir. Bundan əlavə provayderin öz hesabında da xərc limiti qoyun.

### Provayder necə əlavə olunur

1. `az.jeparla.ai.provider` paketində `ImageGenerationProvider`-i implement edən Spring bean yazın, məsələn
   `HiggsfieldImageProvider`:
   - `id()` env dəyərinə bərabərdir (`higgsfield`);
   - `configured()` açar və endpoint varsa `true`;
   - `estimatedCost(request)` bir çağırışın gözlənilən qiyməti (limit bununla yoxlanılır);
   - `generate(request)` provayder bitənə qədər gözləyir (asinxron API-də daxildə polling), `attempt-timeout`
     (5 dəq.) daxilində qayıdır və uğursuzluqda yalnız `ImageGenerationException` atır
     (`ai.provider_error`, `ai.provider_refused`, `ai.timeout`). Provayderin mətni istifadəçiyə getmir.
2. Açarları yalnız env-də saxlayın (məs. `JEPARLA_HIGGSFIELD_API_KEY`), `@ConfigurationProperties` ilə oxuyun,
   loglara yazmayın. Repoya və `application.yml`-ə açar düşmür (gitleaks yoxlayır).
3. `GenerationRequest`-də provayderə gedən hər şey: orijinal şəklin public URL-i, repodakı prompt
   (`backend/src/main/resources/ai/prompts/<KIND>.txt`, dəyişikliyi review-dan keçir), çıxış sayı, 4:5 kəsim və
   parametrlər (#121: auditoriya, poza; #130: modelin istinad şəkilləri). Şəxsi məlumat göndərilmir.
4. Testdə provayderi stand-in ilə əvəz edin (`AiStudioApiTests.StandInProvider` nümunədir), real API-ni CI-da
   çağırmayın.
5. Deploy: `JEPARLA_AI_IMAGE_PROVIDER=higgsfield`, `JEPARLA_AI_MONTHLY_COST_LIMIT=<büdcə>` və provayderin
   açarları. Səhv id ilə tətbiq başlamır (səssizcə sönmür).

Namizədlər və pilot: aşağıda "Provayder müqayisəsi və pilot (#54)". Seçim meyarı: əşyanın forması, rəngi və
daşları dəyişməməlidir; dəyişirsə nəticə rədd edilir. Xərc və lisenziya seçiləndə bu sənədə yazılır.

### Gemini qoşmaq (#313)

Kod: `az.jeparla.ai.provider.GeminiImageProvider` (id `gemini`). Hər çıxış şəkli üçün Gemini API-yə bir
`generateContent` sorğusu gedir (`x-goog-api-key` başlığı ilə): repodakı prompt, məhsulun orijinal şəkli və AI
modelin istinad şəkilləri (ən çox 3). Şəkillər yalnız bizim public bucket-dən (storage-dən birbaşa) oxunur;
başqa ünvan rədd olunur, kənar URL heç vaxt endirilmir. Yalnız 10 MB-a qədər JPEG, PNG, WebP göndərilir. Cavabda şəkil
yoxdursa və ya Google təhlükəsizlik səbəbi ilə bloklayıbsa tapşırıq `ai.provider_refused` (təkrar yoxdur),
HTTP xətası `ai.provider_error`, 120 san.-dən uzun gözləmə `ai.timeout` olur. Google-un mətni satıcıya getmir,
açar loga yazılmır.

Sahibin addımları:

1. **Açar.** [Google AI Studio](https://aistudio.google.com/)-da Jeparla üçün ayrıca layihədə API açarı yaradın.
   Şəkil generasiyası pulsuz səviyyədə məhdud və ya yoxdur; billing açmaq **ödənişli addımdır** və yalnız sahibin
   qərarı ilə edilir. Pulsuz səviyyədə göndərilən məlumat Google-un modellərinin təkmilləşdirilməsində istifadə
   oluna bilər: real satıcı şəkilləri yalnız ödənişli səviyyədə göndərilir (yuxarıdakı cədvəl).
2. **Google tərəfində xərc limiti.** Layihənin billing hesabında aylıq büdcə və xəbərdarlıq qoyun (Google Cloud
   Billing, "Budgets & alerts"), mümkünsə AI Studio-da layihənin xərc limitini də. Bu, API-nin öz limitindən
   əlavədir.
3. **VM-də env** (`deploy/.env`, `chmod 600`; repoya heç vaxt):
   ```
   JEPARLA_AI_IMAGE_PROVIDER=gemini
   JEPARLA_GEMINI_API_KEY=<açar>
   JEPARLA_AI_MONTHLY_COST_LIMIT=10
   ```
   İstəyə bağlı: `JEPARLA_AI_DAILY_JOBS_PER_STORE` (standart 10), `JEPARLA_AI_AUTO_TRY_ON` (addım 5). `.env`-də əvvəldən
   `JEPARLA_GEMINI_MODEL` və ya `JEPARLA_GEMINI_COST_PER_IMAGE` yazılıbsa silin: yeni standartlar işləsin.
   Sonra `deploy/scripts/deploy.sh` (yenidən başlatma kifayətdir).
4. **Aylıq limit.** `JEPARLA_AI_MONTHLY_COST_LIMIT` USD ilə bütün mağazalar üçün sərt limitdir; `0` olanda heç
   nə işə düşmür. Hər şəkil `JEPARLA_GEMINI_COST_PER_IMAGE` (standart `0.036` USD, `gemini-3.1-flash-lite-image`)
   qədər sayılır; məsələn 10 USD təxminən 277 şəkildir. Qiyməti Google-un rəsmi qiymət səhifəsində yoxlayın və
   fərqlidirsə env-də dəyişin. Model `JEPARLA_GEMINI_MODEL` ilə dəyişir.
5. **Avtomatik model üzərində şəkil.** İstəsəniz `JEPARLA_AI_AUTO_TRY_ON=true`: məhsulun ilk orijinal şəkli
   əlavə olunanda `VIRTUAL_TRY_ON` tapşırığı növbəyə düşür (gündəlik kvota və aylıq limit tətbiq olunur), nəticə
   yenə satıcının təsdiqini gözləyir.

   Bu açıq olanda məhsul formasında "Modelsiz" seçimi göstərilmir (şəkil onsuz da hazırlanır), ilk uyğun model
   seçilmiş olur.

**Model və qiymət (Google-un səhifələrində yoxlanılıb: 2026-12-15).** Standart `gemini-3.1-flash-lite-image`-dir:
`gemini-2.5-flash-image` 2027-03-15-də bağlanır və
[Google bunu əvəz kimi göstərir](https://aistudio.google.com/docs/deprecations).

| Model | [Qiymət](https://aistudio.google.com/docs/pricing) (1K şəkil) | Qeyd |
| --- | --- | --- |
| `gemini-3.1-flash-lite-image` (standart) | 0.0336 USD + giriş və "thinking" token-ləri | Yalnız 1K. Google yazır: bir neçə istinad şəkli üçün optimallaşdırılmayıb |
| `gemini-3.1-flash-image` | 0.067 USD + giriş token-ləri | İstinad şəkilləri ilə üz və əşya sabitliyi üçün nəzərdə tutulub |
| `gemini-2.5-flash-image` | 0.039 USD | 2027-03-15-də bağlanır |

- Heç birində pulsuz API səviyyəsi yoxdur: billing olmadan şəkil yaranmır.
- Sorğu formatı (`generateContent`, `generationConfig.imageConfig.aspectRatio`) dəyişməyib; 4:5 dəstəklənir.
  Cavabda `thought` işarəli aralıq şəkil nəticə sayılmır.
- `0.036` hesablamadır: 0.0336 (çıxış) + giriş şəkilləri və "thinking" üçün ehtiyat. Real xərci Google hesabında yoxlayın.
- Üz və ya əşya sabit qalmırsa `.env`-də `JEPARLA_GEMINI_MODEL=gemini-3.1-flash-image` və
  `JEPARLA_GEMINI_COST_PER_IMAGE=0.07` yazın.
- **Real açarla hələ yoxlanılmayıb:** ilk nəticələri pilot protokolu ilə (#54) yoxlayın.

Model seçilməyəndə (kitabxanada uyğun model yoxdursa) prompt standart olaraq **yetkin qadın** model istəyir:
qadın və unisex əşyalar üçün (sahibin qərarı, 2026-11-23), saytın üslubunda: isti krem fon, yumşaq qızılı işıq,
sakit premium görünüş. Kişi zərgərliyi kişi modeldə, uşaq zərgərliyi ayrıca uşaq promptu ilə qalır.

### AI model kitabxanası (#130)

- Admin `/admin/ai-models` səhifəsində (API: `/api/v1/admin/ai-models`) model əlavə edir və dəyişir (ad,
  auditoriya WOMEN/MEN/KIDS, dəri tonu, üslub, mənşə, sıra), istinad şəkillərini poza ilə yükləyir (məhsul
  şəkilləri ilə eyni yoxlanılmış yükləmə: presigned URL, sonra fayl yoxlanılır; public bucket
  `ai-models/<id>/`), şəkli silir, auditoriya üzrə "əsas" seçir, deaktiv edir və geri aktiv edir. Model
  silinmir. Hər dəyişiklik audit jurnalına düşür; yalnız ADMIN (backend yoxlayır).
- Satıcı `GET /api/v1/merchant/ai/models?audience=` ilə yalnız aktiv və şəkli olan modelləri görür;
  `VIRTUAL_TRY_ON` tapşırığında `modelId` göndərir. Deaktiv model yeni tapşırıqda qəbul olunmur
  (`ai.model_inactive`), əvvəl təsdiqlənmiş şəkillər məhsulda qalır.
- Worker modelin istinad şəkillərini `GenerationRequest.referenceImageUrls`-də, auditoriyanı isə prompt
  parametrində provayderə verir: provayder eyni üzü və bədən nisbətini saxlamaq üçün bunlardan istifadə edir.
- Başlanğıc dəsti (#315, `AiModelStarterLibrary`): kitabxanada heç bir model yoxdursa, tətbiq başlayandan təxminən 10
  saniyə sonra 3 qadın model (Aylin, Nərmin, Səbinə: açıq, orta, tünd dəri tonu) özü əlavə olunur, şəkilləri public
  bucket-ə `ai-models/<id>/` altına yazılır. Storage hazır deyilsə 5 dəqiqədən bir təkrar cəhd edilir. Model silinmədiyi
  üçün bu yalnız bir dəfə baş verir: adminin dəyişiklikləri geri qaytarılmır. `JEPARLA_AI_STARTER_MODELS=false`
  söndürür. Şəkillər repodadır (`backend/src/main/resources/ai/models/`), yeni generasiya yoxdur.
- Başlanğıc modellərin istinad şəkillərində öz zinətləri var: prompt onları nəticəyə köçürməməyi tələb edir. Zinətsiz
  istinad şəkli daha etibarlıdır; olanda admin paneldən əvəz edin.
- İkinci dəst (#498): 3 qadın, 3 kişi və 1 uşaq (qız) modeli, hero-dakı 3 xanımla cəmi 10. Bu mənşəli
  (`Vheer, Text to Image, 2026-12-21`) heç bir model yoxdursa, boş olmayan kitabxanaya da bir dəfə əlavə olunur; kişi
  və uşaq auditoriyasında ilk model əsas olur, əsas modeli olan auditoriyada dəyişmir. Üç qadının (Gülnar, Lalə, Zəhra)
  istinad şəklində sırğa var (#500): sırğa məhsulunda nəticəyə diqqətlə baxın.

### Model üzərində şəkil (#121)

- Məhsulun `audience` sahəsi var (WOMEN, MEN, KIDS, UNISEX; `V42__product_audience.sql`). Formada "Kimin
  üçündür" seçilir; göndərilməyəndə yaradılışda kateqoriyadan təklif olunur ("Kişi zərgərliyi" altında MEN,
  "Uşaq zərgərliyi" altında KIDS, qalanı UNISEX), yenilənmədə saxlanılır.
- `GET /api/v1/merchant/ai/models?productId=` yalnız məhsulun auditoriyasına uyğun modelləri qaytarır. Uşaq
  zərgərliyi yalnız uşaq modeldə, uşaq model yalnız uşaq zərgərliyi ilə; UNISEX istənilən yetkin modeldə.
  Uyğunsuz model `400 ai.model_mismatch`.
- Poza kateqoriyadan gəlir (üzük: əl, sırğa: qulaq, boyunbağı/zəncir/asqı: boyun, qolbaq: bilək, dəst və broş:
  yarım portret) və prompt parametrinə düşür. KIDS məhsul üçün ayrıca prompt var
  (`VIRTUAL_TRY_ON_KIDS.txt`: sadə, yaşa uyğun geyim, makiyaj və "yetkin" üslub yoxdur, yaxın kəsim).
- Qalereya qaydası: istənilən şəkil, AI model şəkli də, birinci ola bilər (sahibin qərarı 2026-12-21, #507);
  AI şəkillər qalanda son orijinal silinmir (`409 merchant.last_original`).
- Avtomatik başlatma: `JEPARLA_AI_AUTO_TRY_ON=true` olanda məhsulun ilk orijinal şəkli əlavə edilən kimi
  `VIRTUAL_TRY_ON` tapşırığı növbəyə düşür (uyğun ilk model ilə). Default `false`. Provayder, limit və ya büdcə
  imkan vermirsə heç nə növbəyə düşmür və şəkil yükləməsi pozulmur; nəticə yenə satıcının təsdiqini gözləyir.
- Mağazanın modelləri (#496, `V88__store_try_on_models.sql`): satıcı qeydiyyatda
  (`/sell`, formanın sağında) və ya `/merchant/profile`-da kitabxanadan istədiyi qədər model seçir (#582, `V98`;
  `GET/PUT /api/v1/merchant/ai/store-models`, `{"modelIds": [..]}`; təkrar model
  `400 ai.store_models`, təklif olunmayan model `400 ai.model_inactive`, BLOCKED mağaza `403`). Yükləmədə model
  seçilməyibsə, ilk orijinal şəkil məhsulun auditoriyasına uyğun gələn seçilmiş modellərdən ən çox 2-sində ayrıca
  `VIRTUAL_TRY_ON` tapşırığı olur (sahibin xərc limiti; növbə ən çoxdan istifadə olunmayan modelindir), `JEPARLA_AI_AUTO_TRY_ON` söndürülü olsa da. Yükləmədə seçilən model yeganə tapşırıqdır. Hər
  tapşırıq gündəlik kvota və aylıq büdcədən ayrıca sayılır: 2 model bir şəkil üçün 2 qat xərc deməkdir.
  Provayder qoşulmayıbsa seçim yenə göstərilir və saxlanılır, amma tapşırıq yaranmır: komanda şəkilləri bu seçimə görə
  hazırlayır. Qeydiyyat səhifəsi modelləri ictimai `GET /api/v1/ai-models`-dən oxuyur (yalnız id, ad, şəkil).

### Studiya görünüşü (#119)

- AI Studio-da üçüncü növ: `STUDIO_LOOK`. Satıcının öz şəkli kataloq standartına gətirilir (`docs/DESIGN.md`
  "Məhsul şəkli standartı"): fon silinir, krem fonda mərkəzə qoyulur, yumşaq kölgə, 4:5. Təlimat
  `ai/prompts/STUDIO_LOOK.txt`-dədir.
- Ayrıca prosessor: `JEPARLA_AI_STUDIO_PROCESSOR` (default `none`, "qoşulmayıb"). Eyni
  `ImageGenerationProvider` interfeysi, amma `generative()` `false` qaytarır (əşyanı dəyişmir) və adətən
  `local()` `true`-dur (API-nin CPU-sunda, məs. ONNX fon silmə modeli): aylıq xərc limiti ona tətbiq olunmur,
  mağaza üzrə gündəlik kvota tətbiq olunur (növbə ilə, Oracle ARM VM-i yükləməmək üçün).
- Hər nəticə faylı `ai_assets.ai_generated` (V44) ilə saxlanılır: generativ olmayan nəticə təsdiqdən sonra
  `aiGenerated=false` məhsul şəkli olur, nişansız. Generativ provayder seçilibsə nişan həmişə qalır.
- Orijinal şəkil dəyişmir; nəticə əlavə şəkil kimi gəlir, satıcı istəsə onu birinci edir (#121 qaydası: birinci
  şəkil AI ilə yaradılmış ola bilməz, təmizlənmiş foto isə orijinal sayılır).
- Seçim qaydası (başlanğıcda yoxlanılır): `JEPARLA_AI_STUDIO_PROCESSOR`-a generativ provayder, `JEPARLA_AI_IMAGE_PROVIDER`-ə
  generativ olmayan prosessor yazılsa tətbiq başlamır.

#### Lokal prosessor: `JEPARLA_AI_STUDIO_PROCESSOR=local`

Pulsuz, VM-in öz CPU-sunda, heç bir xarici API olmadan (`az.jeparla.ai.studio`):

1. Orijinal şəkil public bucket-dən oxunur (URL fetch yoxdur), EXIF istiqaməti tətbiq olunur, emal üçün ən çox
   2000 px-ə kiçildilir. JPEG, PNG, WebP.
2. **Seqmentasiya modeli** (ONNX Runtime 1.22, CPU) əşyanın yumşaq maskasını verir. Model şəkil çəkmir, yalnız hər
   piksel üçün "əşya / fon" ehtimalı verir.
3. `StudioComposer` (təmiz Java, model yoxdur): kiçik ləkələr atılır, kənar piksellərdən köhnə fonun rəngi
   çıxarılır, əşya krem `#F7F3EA` fonda mərkəzə qoyulur (4:5 kadrın ~70%-i; orijinal kadrdan çıxan zəncir yeni
   kadrın da həmin kənarından çıxır), altına yumşaq kölgə. Əşyanın öz piksellərinə yalnız bir ümumi parlaqlıq
   əmsalı (0.92-1.15, üç kanal üçün eyni, rəng tonu qalır) tətbiq olunur. Nəticə JPEG, 800-1600 px en; faylın
   JPEG şərhində "Jeparla studio look ... not generated or redrawn" yazılır (emal olunmuş foto işarəsi).
4. Maskada əşya tapılmasa tapşırıq `ai.bad_result` ilə bitir (boş kadr qaytarılmır).

| Model (`JEPARLA_AI_STUDIO_MODEL`) | Lisenziya | Fayl | Giriş | RAM (pik, proses) | Vaxt / şəkil |
| --- | --- | --- | --- | --- | --- |
| `isnet` (default): IS-Net general use, [DIS](https://github.com/xuebinqin/DIS) | Apache-2.0 | 179 MB | 1024 px | ~1.05 GB (heap daxil) | ~10-13 s 2 thread x64 masaüstü; ARM VM-də ~15-30 s (gözlənilən) |
| `u2netp`: [U2-Net](https://github.com/xuebinqin/U-2-Net) kiçik | Apache-2.0 | 4.6 MB | 320 px | ~0.5 GB (heap daxil) | ~5 s (çoxu kompozisiya); zəncirdə kobud |

Ölçmə: 2026-11-18, 800x1000 foto, `-Xmx512m`, 2 thread, Windows x64 masaüstü. ARM VM-də ölçmə sahibin
yoxlamasıdır (#282). Tapşırıq asinxrondur (`attempt-timeout` 5 dəq.), satıcı gözləmir.

- Fayllar: [rembg](https://github.com/danielgatis/rembg) (MIT) layihəsinin `v0.0.0` release asset-ləri, SHA-256
  kodda sabitdir (`SegmentationModel`): `isnet-general-use.onnx` `60920e99c454...`, `u2netp.onnx` `309c8469258d...`.
  Fayl repoya düşmür: prosessor seçiləndə tətbiq başlayandan sonra fonda `JEPARLA_MODELS_DIR`-ə (prod-da
  `models-data` volume) bir dəfə endirilir; hash uyğun gəlməsə yüklənmir, prosessor "qoşulmayıb" qalır.
  CI heç nə endirmir (testlər saxta seqmentator ilə).
- Canlı serverdə 2026-12-30-dan açıqdır. Ölçmə (ARM VM, 2 thread, 3 real mağaza şəkli): 6.3-6.5 s / şəkil, yaddaş
  ən çox ~1 GB. Rəng, forma və daşlar dəyişmədi. Əldə çəkilmiş boyunbağıda barmağın ucu qaldı: satıcı nəticəni
  təsdiqləməzdən əvvəl belə hissələrə baxmalıdır.
- Hazırda serverdə `JEPARLA_API_MEM_LIMIT=5g` və `-XX:MaxRAMPercentage=30` (heap 1.5 GB) var: şəkillə axtarış, studiya
  görünüşü, şəkil videosu və PDF prosesi eyni anda işləyə bilər.
- ONNX Runtime (MIT) Java heap-dən kənar yaddaş işlədir. Prosessoru təkbaşına açanda `deploy/.env`-də:
  `JEPARLA_API_MEM_LIMIT=4g` və `JEPARLA_API_JAVA_OPTS=-XX:MaxRAMPercentage=50 -XX:+ExitOnOutOfMemoryError`
  (heap 2 GB, model üçün ~2 GB yer). VM-də 12 GB var; pullu resurs lazım deyil.
- Bir anda bir şəkil emal olunur (növbə), `JEPARLA_AI_STUDIO_THREADS=2`.
- Eyni pipeline komanda sətrindən: `./gradlew studioLook --args="--size 800x1000 --out build/studio <fayllar>"`
  (demo fotolar belə hazırlanıb, `docs/credits.md`).

#### Brauzerdə: "dizayna uyğunlaşdır" (2026-11-24)

Eyni studiya görünüşü, amma serversiz və növbəsiz: yükləmə anında, admin və ya satıcının öz brauzerində.

- Harada: məhsul formasında hər şəklin altında sehrli çubuq düyməsi (`ImageUpload`), admin panelində
  `/admin/photos` ("Məhsul şəkilləri": bir neçə şəkli emal edib endirmək, demo kataloq üçün). Formada düymə
  yalnız bu formada yeni seçilmiş (hələ saxlanmamış, `data:`) şəkillərdə görünür: saxlanmış şəkil R2 public
  bucket-dədir, bucket-də GET üçün CORS qaydası yoxdur, ona görə brauzer onu yenidən oxuya bilmir. Saxlanmış
  şəkli uyğunlaşdırmaq üçün satıcı onu yenidən seçir.
- Ağ fonda gümüş və ağ qızıl: U2-Net-p kənarda ağ hale və solğun zolaq qoyur (PR #328 rəyi); nəticə heç vaxt
  avtomatik tətbiq olunmur, belə şəkildə "Orijinalı saxla" seçilir.
- Nə edir (`frontend/src/lib/image-fit/`): `compose.ts` backend-dəki `StudioComposer`-in TypeScript surətidir
  (maska təmizlənir, köhnə fonun rəngi kənarlardan çıxarılır, bir ümumi parlaqlıq əmsalı 0.92-1.15, krem fonda
  4:5 kadrın ~70%-i, kölgə). Fon `docs/design/tokens.json`-un `light.bg` (krem), kölgə `scene.green` (tünd yaşıl)
  rəngindədir (`brand-colors.json`). Nəticə 800x1000 WebP (WebP kodlayıcısı olmayan brauzerdə JPEG).
- Model: U2-Net-p (Apache-2.0, 4.6 MB), `frontend/public/models/u2netp.onnx`, backend ilə eyni SHA-256; brauzer
  faylı yükləyəndən sonra hash-i yoxlayır, uyğun deyilsə işləmir. ONNX Runtime Web 1.22.0 (MIT), WebAssembly, bir
  thread. IS-Net (179 MB) brauzer üçün çox böyükdür.
- Seçilməyən: `@imgly/background-removal` (AGPL-3.0: bütün saytın mənbəyini açmağı tələb edə bilər; model də
  onların CDN-indən gəlir), pullu API-lər (remove.bg və s.), qeyri-kommersiya lisenziyalı modellər (RMBG-1.4).
- Yükləmə: model və runtime yalnız düyməyə basanda `import()` ilə gəlir; ictimai səhifələrin skript büdcəsinə
  düşmür.
- Seçim istifadəçinindir: əvvəl/sonra yan-yana göstərilir, "Uyğunlaşdırılmışı götür" və ya "Orijinalı saxla".
  Götürüləndən sonra da şəklin altındakı düymə ilə orijinal qaytarılır (form saxlanana qədər).
- Dürüstlük: redaktədir, generasiya deyil (yuxarıdakı #119 qərarı ilə eyni), ona görə `aiGenerated=false`, nişan
  yoxdur. `CLAUDE.md` qaydası "AI ilə yaradılmış" şəkillər üçündür; fon silmə əşyanın forma, rəng və daşlarını
  dəyişmir.
- Keyfiyyət: U2-Net-p kobud modeldir; nazik zəncir və sapda kənarlar yumşaq ola bilər. Ona görə nəticə heç vaxt
  avtomatik qoyulmur.

### Dürüstlük

- Provayder qoşulmayanda heç bir nümunə AI şəkil göstərilmir.
- Hər təsdiqlənmiş AI şəkil `aiGenerated=true` ilə saxlanılır; alıcıya nişan göstərilmir (sahibin qərarı, #503,
  `frontend/src/lib/ai-label.ts`). Birinci şəkli satıcı seçir, AI model şəkli də ola bilər (#507).
- Modellər real şəxs deyil; real insan şəkli yüklənmir.

## Provayder müqayisəsi və pilot (#54)

Bu bölmə qərar sənədinin layihəsidir: hansı provayder və hansı məhsul növü ilə başlanır. **Qərarı sahib verir**,
pilot real generasiya tələb etdiyi üçün yalnız sahibin təsdiqi və büdcəsi ilə keçirilir (sahibin qərarı,
2026-11-14: ödənişli generasiya və ödənişli xidmət yoxdur). Pilot #282-də sahibin bəndi kimi izlənilir.

### Namizədlər

**Diqqət: qiymətlər, pulsuz limitlər və lisenziya şərtləri tez dəyişir. Cədvəldəki hər rəqəm ümumi ictimai
məlumata əsaslanan təxmindir, 2026-11-18-də yoxlanılmayıb: istifadədən əvvəl provayderin rəsmi qiymət və
şərtlər səhifəsində yoxlayın** və yoxlama tarixini bura yazın.

| Provayder (növ) | Nə üçün | Qiymət (təxmini, yoxlanmalıdır) | Pulsuz limit (yoxlanmalıdır) | Qeyd |
| --- | --- | --- | --- | --- |
| Google Gemini şəkil modeli (API, Google AI Studio açarı) | AI fotosessiya, şəkil redaktəsi, model üzərində (istinad şəkilləri ilə) | şəkil başına təxminən 0.04 USD səviyyəsində | Veb interfeysdə sınaq var; API-də şəkil generasiyasının pulsuz kvotası məhdud və ya yoxdur | Pulsuz səviyyədə göndərilən məlumat modelin təkmilləşdirilməsində istifadə oluna bilər: real satıcı şəkilləri yalnız ödənişli səviyyədə |
| OpenAI şəkil modeli (API) | AI fotosessiya, redaktə | keyfiyyətdən asılı, şəkil başına təxminən 0.01-0.20 USD | Adətən yoxdur | Kiçik detallarda (daş sayı, damğa) dəyişiklik riski pilotda ölçülməlidir |
| Higgsfield (abunə, kredit) | Məhsul şəkli, "product on model", video | aylıq plan + kredit; şəkil başına qiymət plana bağlıdır | Sınaq krediti ola bilər | API şərtləri və kommersiya lisenziyası ayrıca yoxlanmalıdır |
| fal.ai / Replicate (açıq modellərin hostinqi, məs. FLUX Kontext) | Redaktə, fon dəyişmə, "product on model" | şəkil və ya GPU saniyəsi başına; təxminən 0.03-0.08 USD | Kiçik başlanğıc krediti ola bilər | Hər modelin öz lisenziyası var (bəziləri kommersiya üçün ayrıca icazə tələb edir) |
| Geyim try-on xidmətləri (məs. FASHN) | Virtual try-on | şəkil başına təxminən 0.05-0.10 USD | Sınaq krediti ola bilər | Geyim üçün qurulub; zərgərlikdə (kiçik əşya, daş) nəticə zəif ola bilər |
| Lokal, generativ olmayan fon silmə (açıq model, ONNX, VM CPU) | Yalnız `STUDIO_LOOK` (#119) | 0 (VM-in CPU-su) | Yoxdur (lazım deyil) | Model lisenziyası kommersiya istifadəsinə icazə verməlidir; bəzi tanınmış fon silmə modelləri yalnız qeyri-kommersiyadır. Generativ deyil: nişan qoyulmur |

### Pilot protokolu

1. **Dəst:** 20-30 real məhsul şəkli, satıcının yazılı icazəsi ilə (növlər üzrə: üzük, sırğa, boyunbağı/asqı,
   qolbaq; qızıl, gümüş, daşlı və daşsız). Şəkillər yalnız pilot üçündür və pilotdan sonra provayderdə silinir.
2. **Hər provayderdə eyni giriş:** repodakı promptlar (`backend/src/main/resources/ai/prompts/`), 4:5, eyni
   istinad şəkilləri. Hər məhsul üçün 1-2 nəticə.
3. **Ölçülən:**
   - əşyanın qorunması: forma, rəng, daşların sayı və yeri, ölçü nisbəti. İki nəfər ayrıca qiymətləndirir:
     "keçdi" yalnız hər ikisi razıdırsa. Biri "dəyişib" deyirsə nəticə rədd edilir;
   - şəkil başına real xərc (provayder hesabından, `ai_job_attempts.cost` ilə müqayisə);
   - cavab müddəti (median və ən uzun);
   - uğursuzluq və imtina faizi;
   - lisenziya: nəticəni kommersiya məqsədilə istifadə etmək olarmı, məlumat təlimdə istifadə olunurmu.
4. **Hesabat:** provayder x məhsul növü cədvəli (keçid faizi, orta xərc, median müddət). Saxta və ya seçilmiş
   nəticə yoxdur: bütün nəticələr, rədd edilənlər də, sayılır.
5. **Qərar:** keçid faizi ən yüksək və xərci büdcəyə sığan provayder, ilk olaraq ən yaxşı nəticə verən məhsul
   növü ilə (PLAN 5.12: əvvəl boyunbağı və sırğa). Qərar bu bölməyə tarix və sahibin adı ilə yazılır, sonra
   provayder `ImageGenerationProvider` kimi qoşulur (yuxarıda "Provayder necə əlavə olunur").

### Qərar

2026-11-23, sahib: AI Studio-nun (model üzərində görünüş və AI fotosessiya) provayderi Google Gemini-dir
(əvvəl `gemini-2.5-flash-image`, 2026-12-15-dən `gemini-3.1-flash-lite-image`), yuxarıda "Gemini qoşmaq" (#313). Aylıq büdcə (`JEPARLA_AI_MONTHLY_COST_LIMIT`) və
qiymətin yoxlama tarixi sahib təyin edəndə bura yazılır. Yuxarıdakı pilot protokolu ilk real nəticələrin
yoxlanmasında yenə tətbiq olunur.
