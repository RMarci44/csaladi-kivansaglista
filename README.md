# Családi Kívánságlista 🎁

Közös családi kívánságlista, ahol mindenki látja egymás kívánságait, és titokban le tudja foglalni az ajándékokat anélkül, hogy bárki látná, ki foglalta le.

## 100% Ingyenes hosztolás (Render.com + Neon.tech)

Ez a kombináció teljesen ingyenes, nem jár le 30 nap után, és az adatok sem vesznek el újraindításkor:

### 1. Ingyenes adatbázis létrehozása (Neon.tech)
1. Regisztrálj ingyenesen a [neon.tech](https://neon.tech) oldalon (pl. GitHub fiókkal).
2. Hozz létre egy új projektet (pl. `csaladi-kivansaglista`).
3. Másold ki a **Connection string**-et (`postgresql://...` formátumú `DATABASE_URL`).

### 2. Webalkalmazás elindítása (Render.com)
1. Regisztrálj / jelentkezz be a [render.com](https://render.com) oldalra GitHub fiókkal.
2. Kattints a **New + → Web Service** gombra, és válaszd ki ezt a GitHub repository-t.
3. Állítsd be:
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: `Free`
4. Az **Environment Variables** résznél add hozzá:
   - Kulcs: `DATABASE_URL`
   - Érték: a Neon-tól kimásolt `postgresql://...` link.
5. Kattints a **Deploy Web Service** gombra.

Pár perc múlva kapsz egy saját `https://csaladi-kivansaglista.onrender.com` linket, amit elküldhetsz a családnak!
*(Megjegyzés: az ingyenes Render csomag 15 perc tétlenség után elalszik, ilyenkor az első megnyitás ~20-30 másodpercig tart, utána azonnal működik.)*

## Helyi futtatás (fejlesztéshez)
Ha nincs megadva `DATABASE_URL`, az alkalmazás automatikusan helyi SQLite adatbázist használ (`data/wishlist.db`):

```bash
npm install
npm start
```
