# 정리수납 교육 만족도 조사

교육이 끝난 뒤 이용자가 휴대폰으로 답하고, 담당자가 PC에서 통계와 결과보고서를 보는 웹앱입니다.

## 주소

- 이용자 설문: `/?c=회차번호` (담당자 화면 ①번 탭에서 링크가 만들어져요)
- 담당자 관리: `/admin`

## Vercel에 넣을 환경변수 6개

| 이름 | 어디서 찾나요 (Firebase 프로젝트 설정 → 내 앱) |
| --- | --- |
| VITE_FIREBASE_API_KEY | apiKey |
| VITE_FIREBASE_AUTH_DOMAIN | authDomain |
| VITE_FIREBASE_PROJECT_ID | projectId |
| VITE_FIREBASE_STORAGE_BUCKET | storageBucket |
| VITE_FIREBASE_MESSAGING_SENDER_ID | messagingSenderId |
| VITE_FIREBASE_APP_ID | appId |

## 문항을 바꾸고 싶을 때

`src/questions.js` 한 파일만 고치면 설문, 통계, 보고서가 함께 바뀝니다.
(문항 개수는 6개로 맞춰져 있어요. Firestore 보안 규칙도 6개 기준입니다.)
