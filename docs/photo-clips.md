# Şəkildən avtomatik 15 saniyəlik video

Hər yüklənmiş məhsul şəklindən serverdə 15 saniyəlik səssiz video hazırlanır: virtual kamera əşyaya yavaşca
yaxınlaşır, detalın yanından keçir və geri çəkilir. Pulsuzdur: xarici xidmət, açar və ödəniş yoxdur, şəkil
serverdən kənara göndərilmir.

## Necə işləyir (`az.jeparla.clip`)

1. Yeni şəkil `product_images.clip_status = PENDING` ilə yazılır (V78). Köhnə şəkillər də növbədədir,
   yeni yüklənənlər əvvəl gedir. Demo şəkillər (`demo/...`) götürülmür.
2. `ClipWorker` şəkilləri bir-bir götürür: dərinlik modeli (Depth Anything V2 Small, Apache-2.0) hansı hissənin
   yaxın olduğunu tapır, `ClipRenderer` 450 kadrı satıcının öz piksellərindən çəkir (720x900, 30 kadr/s),
   `ffmpeg` onları H.264 MP4-ə yığır (təxminən 1 MB).
3. Hazır video məhsul səhifəsində öz şəklindən sonra gəlir və "Şəkildən hazırlanıb" yazısı daşıyır. Fayl yalnız
   alıcı oynat düyməsini basanda yüklənir. Satıcının öz videosu (#117) ayrıdır və əvəz olunmur.
4. Alınmasa, 3 cəhddən sonra `FAILED`: satıcıya və bütün aktiv adminlərə məhsul üzrə bir bildiriş gedir.
   Şəkil olduğu kimi qalır və adi moderasiya qaydası ilə kataloqa çıxır.

Bu, 3D model deyil: əşyanın şəkildə görünməyən tərəfi uydurulmur, kamera yalnız görünən üz ətrafında azca hərəkət edir.

## Parametrlər

| Dəyişən | Default | Nədir |
| --- | --- | --- |
| `JEPARLA_CLIPS_ENABLED` | API: `false`, production compose: `true` | söndürüləndə heç nə yüklənmir, şəkillər növbədə gözləyir |
| `JEPARLA_CLIPS_THREADS` | `1` | modelin və ffmpeg-in CPU axınları |
| `JEPARLA_FFMPEG` | `ffmpeg` | proqram (Docker image-də var) |

Model (99 MB) ilk işdə bir dəfə `JEPARLA_MODELS_DIR`-ə endirilir, SHA-256 ilə yoxlanılır və yalnız növbə boş
olmayanda yaddaşda qalır. O, Java heap-dən kənarda işlədiyi üçün API konteynerinin limiti 3 GB, heap 50%-dir.

Sürət: kompüterdə bir şəkil 2-3 dəqiqə çəkdi; serverdə (ARM, 2 nüvə) hələ ölçülməyib. Növbə bir-bir getdiyi üçün
çox şəkil birdən yüklənəndə videolar saatlarla sonra hazır ola bilər.

## Yoxlama

```bash
cd backend && ./gradlew productClip --args="ÇIXIŞ_QOVLUĞU şəkil.jpg"
```
