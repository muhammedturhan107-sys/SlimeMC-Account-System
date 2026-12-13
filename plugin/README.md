# SlimeAccount 1.0.0

Paper 1.21.11 / Java 21 için SlimeMC web hesap doğrulama eklentisi.

## Komut
- `/giriş <e-posta> <şifre>` (ASCII alternatif: `/giris`)

## Kurulum
1. Derlenen `SlimeAccount-1.0.0.jar` dosyasını sunucunun `plugins` klasörüne koy.
2. Sunucuyu bir kez başlatıp kapat.
3. `plugins/SlimeAccount/config.yml` içindeki `api-base-url`, `register-url` ve gizli `api-key` alanlarını ayarla.
4. Sunucuyu yeniden başlat.

**Güvenlik:** Kalıcı UUID oturumları yalnızca `online-mode=true` iken kullanılır. API anahtarını GitHub'a koyma. Komut satırına şifre yazılması sunucu komut kayıtlarında görünebilir; üretim API'si hazır olmadan gerçek hesap şifresiyle deneme yapma.

## Site API sözleşmesi (sunucu tarafında ayrıca uygulanmalı)
Eklenti aşağıdaki HTTPS uç noktalarını bekler. Şu an web sitesine henüz eklenmiş oldukları doğrulanmadı:
- `POST /api/minecraft/login`: `{uuid, username, email, password}`; başarılıysa `{ "ok": true }`. Şifreyi sunucu tarafında hash ile doğrula ve e-posta hesabını UUID'ye bağla.
- `POST /api/minecraft/session`: `{uuid, username}`; UUID'nin bağlı olduğu hesap hâlâ geçerliyse `{ "ok": true }`.
- Her iki istekte `X-API-Key` başlığı zorunludur. Anahtar sadece sunucu ortamında tutulmalıdır.

Bu eklenti tek başına web kayıt sistemini kurmaz; web API entegrasyonu sonraki aşamadır.
