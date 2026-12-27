# Forge

Konuşarak yazılım yazdıran telefon uygulaması. Ne istediğini yazarsın, Forge dosyaları üretir; sonraki isteklerinde projenin güncel kodunu görerek devam eder.

- `frontend/`: Expo (React Native) uygulaması
- `backend/`: FastAPI sunucusu, MongoDB
- `render.yaml`: ücretsiz Render kurulumu

## Ücretsiz kurulum

1. **Veritabanı:** MongoDB Atlas'ta ücretsiz (M0) küme aç, bağlantı adresini al. Ağ erişimine `0.0.0.0/0` ekle (Render'ın ücretsiz planında sabit adres yok; güçlü bir veritabanı şifresi kullan).
2. **Yapay zekâ:** aistudio.google.com adresinden ücretsiz Gemini anahtarı al. İstersen yedek olarak openrouter.ai anahtarı ekle.
3. **Sunucu:** Render'da New > Blueprint ile bu repoyu seç. `backend/.env.example` içindeki değerleri panelde doldur.
4. **Uygulama:** Releases sayfasındaki APK'yı kur, e-posta ve şifrenle gir. İlk girişte yazdığın şifre hesabının şifresi olur.

Yalnız `ALLOWED_EMAILS` listesindeki adresler hesap açabilir. Ücretli modeller `ALLOW_PAID=1` yapılmadıkça hiç kullanılmaz.

Ücretsiz Gemini katmanında yazılanlar Google tarafından ürün geliştirmede kullanılabilir: şifre, anahtar ve müşteri bilgisi yazma.

## Geliştirme

```bash
cd backend && pip install -r requirements-dev.txt && python -m pytest -q
cp .env.example .env && uvicorn server:app --port 8001
cd frontend && yarn install && EXPO_PUBLIC_BACKEND_URL=http://localhost:8001 yarn web
```

## Denemeler
- `cd backend && python -m pytest -q`: sunucu
- `cd frontend && yarn test`: önizleme sayfasının kurulması
- `Telefon denemesi` iş akışı: uygulamayı Android emülatöründe `backend/tests/sahte_sunucu.py` ile baştan sona dener
