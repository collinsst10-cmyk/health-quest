# js/vendor/supabase.js 다시 만들기

로그인·크루에 쓰는 Supabase 라이브러리는 앱 파일에 넣어 둔다. 예전에는 켤 때마다 바깥 주소(jsdelivr)에서 받아서,
인터넷이 약하면 로그인·동기화가 늦거나 안 됐고, 버전도 고정되지 않았다.

새 버전으로 바꿀 때만 빈 폴더에서 실행한다 (앱 폴더에 설치하지 않는다).

```
npm init -y && npm i @supabase/supabase-js@2.121.0 esbuild
echo "export { createClient } from '@supabase/supabase-js';" > entry.mjs
npx esbuild entry.mjs --bundle --minify --format=esm --platform=browser --target=es2022 --legal-comments=none --outfile=supabase.js
```

나온 `supabase.js`를 `js/vendor/`에 덮어쓰고, 구글·카카오 로그인과 크루 채팅이 되는지 확인한다.
