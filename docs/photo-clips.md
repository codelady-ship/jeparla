# Məhsulun şəkillərindən avtomatik 15 saniyəlik video

Hər təsdiqlənmiş məhsula serverdə bir səssiz video hazırlanır (#516): əvvəl satıcının orijinal şəkli, sonra
studiya, sonra model. Virtual kamera əşyaya yavaşca yaxınlaşır, detalın yanından keçir və geri çəkilir.
Pulsuzdur: xarici xidmət, açar və ödəniş yoxdur, şəkil serverdən kənara göndərilmir. Əvvəl hər şəkilə ayrıca
video hazırlanırdı (#400, V78); indi hazırlanmır və göstərilmir.

## Necə işləyir (`az.jeparla.clip`)

1. Növbə `products.clip_*` sütunlarındadır (V89). Məhsul özü növbəyə düşür: özü və mağazası `APPROVED`-dirsə, yüklənmiş videosu
   yoxdursa və şəkilləri son videodakı şəkillərdən fərqlidirsə. Demo məhsullar götürülmür.
2. `ClipWorker` məhsulları bir-bir götürür və hər növdən ilk şəkli seçir: orijinal, studiya (AI, modelsiz), model.
   Dərinlik modeli (Depth Anything V2 Small, Apache-2.0) hansı hissənin yaxın olduğunu tapır, `ClipRenderer`
   kadrları şəkillərin öz piksellərindən çəkir, `ProductClip` onları yarım saniyəlik yumşaq keçidlə birləşdirir
   (hərəsi 5 saniyə; iki şəkil varsa 7.5, bir şəkil varsa 15). `ffmpeg` 450 kadrı H.264 MP4-ə yığır (720x900,
   30 kadr/s, təxminən 1 MB).
3. Video məhsul səhifəsində məhsulun videosu kimi 3-cü kadrda görünür, "Şəkillərdən hazırlanıb" yazısı və AI şəkli
   varsa "AI video" nişanı ilə. Fayl yalnız alıcı oynat düyməsini basanda yüklənir. Yüklənmiş video (#117) olan
   məhsulda o göstərilir və avtomatik video hazırlanmır.
4. Yeni şəkil təsdiqlənəndə video yenidən hazırlanır; yalnız şəkillərin sırası dəyişibsə, məhsula 24 saatda ən çoxu
   bir dəfə. Yenisi hazır olana qədər köhnəsi qalır. Videodakı şəkil silinəndə isə video
   dərhal səhifədən götürülür və faylı silinir.
5. Alınmasa, 5 dəqiqə ara ilə 3 cəhddən sonra `FAILED`: yalnız adminlərə bildiriş gedir, məhsul videosuz qalır. Sonra həftədə bir dəfə, yeni bildiriş olmadan yenidən cəhd edilir; yeni şəkil gələndə dərhal.
   Storage kəsintisi, çatışmayan `ffmpeg` və ya model cəhd sayılmır: iş 5 dəqiqə dayanır (#423).

Bu, 3D model deyil: əşyanın şəkildə görünməyən tərəfi uydurulmur, kamera yalnız görünən üz ətrafında azca hərəkət edir.

## Parametrlər

| Dəyişən | Default | Nədir |
| --- | --- | --- |
| `JEPARLA_CLIPS_ENABLED` | API: `false`, production compose: `true` | söndürüləndə heç nə yüklənmir, məhsullar növbədə gözləyir |
| `JEPARLA_CLIPS_THREADS` | `1` | modelin və ffmpeg-in CPU axınları |
| `JEPARLA_FFMPEG` | `ffmpeg` | proqram (Docker image-də var; Linux-da `nice -n 19` ilə işləyir) |

Model (99 MB) ilk işdə bir dəfə `JEPARLA_MODELS_DIR`-ə endirilir, SHA-256 ilə yoxlanılır və yalnız növbə boş
olmayanda yaddaşda qalır. O, Java heap-dən kənarda işlədiyi üçün API konteynerinin limiti 3 GB, heap 50%-dir.

Serverdə ölçmə (2026-12-30, ARM, 2 nüvə, #424). Üç demo şəkildən bir video `ProductClipCli` ilə, API-dən ayrı
konteynerdə, 2 axınla hazırlanıb; bu, production-dakı 1 axından ağır haldır. API-yə ardıcıl 150 kataloq sorğusu
göndərilib (`/api/v1/products`, server daxilindən):

| | Videosuz | Video hazırlananda |
| --- | --- | --- |
| API cavabı, p50 | 50 ms | 63 ms |
| API cavabı, p95 | 59 ms | 103 ms |
| CPU | - | 177-183% (200%-dən) |
| Yaddaş | API 590 MB | API 590 MB + video 757 MB |

Bir video 45 saniyə çəkib (875 KB). Cəmi yaddaş 1.4 GB-a yaxındır, konteynerin həddi 3 GB-dır. Production-da 1 axınla
müddət uzun ola bilər: real məhsulla ölçülməyib, `Clip of product ... made in ... s` sətri API-nin jurnalındadır.

## Yoxlama

```bash
cd backend && ./gradlew productClip --args="ÇIXIŞ.mp4 orijinal.jpg studiya.jpg model.jpg"
```
