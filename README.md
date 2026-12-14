# Dead City — Last Light

لعبة زومبي ثلاثية الأبعاد تعمل على Windows. تلعب وحدك أو مع صديق.

A 3D zombie survival game for Windows. Play alone or with a friend.

## التنزيل / Download

1. اضغط على **Releases** في يمين الصفحة.
2. نزّل الملف `Dead City Setup 1.0.0.exe`.
3. شغّل الملف. سيثبّت اللعبة على جهازك.

Windows قد يعرض تحذيراً لأن الملف غير موقّع. اضغط **More info** ثم **Run anyway**.

## اللعب مع صديق / Play together

الطريقة الأسهل: نفس شبكة Wi-Fi.

1. على جهازك: `HOST ROOM` ثم `SHARE ON LAN`.
2. انسخ الرابط الذي يظهر، وأرسله لصديقك.
3. جدار حماية Windows قد يسأل. اختر **Allow access**.
4. على جهاز صديقك: أدخل الرابط في `JOIN ROOM`.

على شبكتين مختلفتين، تحتاج أن تفتح المنفذ `3000` (TCP) في الراوتر، وتعطي صديقك عنوان IP العام.

## التشغيل من المصدر / Run from source

```
npm install
npm run build
npm run electron:dev
```

خادم مشترك بدون واجهة:

```
npm start
```

## الاختبارات / Tests

```
bun test
npm run test:coop
npm run test:desktop
```

## الترخيص

لا ترخيص. كل الحقوق محفوظة.
