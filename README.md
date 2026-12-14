# Dead City — Last Light

لعبة زومبي ثلاثية الأبعاد تعمل على Windows. تلعب وحدك أو مع صديق.

A 3D zombie survival game for Windows. Play alone or with a friend.

## التنزيل / Download

1. اضغط على **Releases** في يمين الصفحة.
2. نزّل الملف `Dead City Setup 1.1.0.exe`.
3. شغّل الملف. سيثبّت اللعبة على جهازك.

Windows قد يعرض تحذيراً لأن الملف غير موقّع. اضغط **More info** ثم **Run anyway**.

## اللعب مع صديق على شبكة أخرى / Play over the internet

الأسهل: يفتح صديقك رابطاً في المتصفح. لا ينزّل شيئاً.

1. افتح اللعبة على جهازك.
2. اكتب اسمك، واكتب رمز غرفة من 4 أحرف، ثم اضغط `HOST ROOM`.
3. اضغط `PLAY OVER INTERNET`.
   في المرة الأولى تنزل أداة مساعدة (55 ميغابايت). انتظر دقيقة.
4. يظهر رابط مثل `https://xxxx.trycloudflare.com/?room=ABCD`. انسخه.
5. أرسل الرابط لصديقك. يفتحه في Chrome أو Edge.
6. رمز الغرفة يكون مكتوباً. يكتب اسمه ويضغط `JOIN ROOM`.

اللعبة تبدأ معاً. من يضغط `PLAY OVER INTERNET` هو المضيف. إذا خرج، يصير الصديق مضيفاً.

لإغلاق الرابط: اضغط الزر مرة ثانية. يصير `INTERNET LINK ON` ثم ينطفئ.

الرابط مؤقت. يتغير في كل مرة تشغّل اللعبة.

## اللعب على نفس الشبكة / Play on the same network

1. على جهازك: `HOST ROOM` ثم `SHARE ON LAN`.
2. انسخ الرابط وأرسله لصديقك. يفتحه في المتصفح.
3. جدار حماية Windows قد يسأل. اختر **Allow access**.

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
