# 통영 여행 스케줄러 Rev.3.0.1

Google 로그인 기반 2인 공동 편집용 여행 스케줄러. 기준 원본은 통영 1박 2일 Rev.2.3.1이다.

## 현재 구성

- Firebase 프로젝트: travel-scheduler-dhl, Firestore 서울, Spark 유지.
- 공개 GitHub Pages: https://dhl1125.github.io/Travel-Scheduler/
- Firebase JavaScript SDK 13.5.1 모듈형 CDN (App/Auth/Firestore/AI Logic/App Check).
- 원본 일정은 공개 코드에 내장하지 않는다. 로그인 후 소유자가 원본 HTML 또는 JSON을 가져오면 최초 여행 데이터가 생성된다.
- Firestore의 트랜잭션 및 Security Rules가 초대 수락 경쟁, 2인 제한, 일정 수정 revision, 접근 권한을 검증한다.
- 서버 Functions 소스는 향후 Blaze 확장용이다. Spark 환경에서는 배포하지 않는다.

## 설정 및 배포

1. Firebase Authentication Google Provider와 승인 도메인 dhl1125.github.io를 설정한다.
2. Firebase Console > Firestore Database > Rules에서 저장소의 firestore.rules 전체 내용을 게시한다. Firebase CLI에서 이미 인증했다면 아래 명령으로 규칙만 배포할 수 있다.

```powershell
firebase deploy --only firestore:rules --project travel-scheduler-dhl
```

3. GitHub Pages Settings > Pages에서 main 브랜치의 / (root)를 소스로 설정한다. 루트의 index.html 및 JavaScript 모듈을 이용한다.
4. 서비스 URL에서 소유자 Google 로그인 후 원본 HTML을 가져온다. 여행 URL을 보관하고 초대 링크를 생성한다. 초대자는 다른 Google 계정으로 로그인해 링크를 수락한다.
5. Firebase AI Logic > Gemini Developer API와 App Check > Web reCAPTCHA Enterprise를 설정하고 공개 사이트 키를 firebase-config.js의 appCheckSiteKey에 입력한다. AI Logic 인증 사용자 모드 및 App Check 집행을 활성화한다. Spark는 유지한다.

Gemini 비밀 키는 클라이언트에 포함하지 않는다. 이전 노출 키를 폐기하고 Firebase AI Logic을 통한 Gemini 3.5 Flash-Lite 연결을 사용한다. 사이트 키 등록 전에는 공동 편집 기능을 사용할 수 있으며 AI 연결 기능에는 설정 안내가 표시된다. 독립 HTML에서는 개인 키를 세션에 직접 입력할 수 있다. 키는 저장 파일에 포함되지 않는다.

## 데이터 및 권한

- trips: owner, members, profiles, maxMembers=2, revision, activeInviteId.
- fields, days, items: 원본 필드/일정 ID, revision, 삭제 표시, 수정자, 서버 수정 시각.
- invitations: 무작위 256비트 토큰 SHA-256 해시 ID, 만료 및 사용 상태. 로그인 사용자가 정확한 미사용 링크를 소지한 상태에서만 수락 가능하다.
- auditLogs: 수정 UID, revision, 대상, 서버 시각.
- 동일 항목 충돌 시 서버/사용자 값을 선택한다. 다른 항목은 별도로 수정할 수 있다. 오프라인 미저장 변경은 사용자별 브라우저 임시 데이터에 보존된다.
- 소유자만 기존 HTML 저장 기능을 이용하여 동기화된 여행을 백업한다. 새 여행으로 가져오는 기능을 지원한다.

## 테스트

로컬 개발에서는 private/trip-seed.json을 이용해 아래를 실행한다.

```powershell
node test-local.cjs
node --check public/firestore-service.js
node --check public/collaboration.js
node --check public/ai-service.js
```

실제 Firestore Security Rules 테스트는 test-firestore.cjs와 로컬 Firestore 에뮬레이터를 이용한다. 결과와 운영 단계의 남은 검증은 TEST-RESULTS.md에 기록한다.

공개 저장소에는 private/ 폴더와 원본 HTML, 키 및 로컬 환경 파일을 포함하지 않는다.

