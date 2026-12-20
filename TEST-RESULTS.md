# Rev.3.0.1 테스트 결과

## 검증된 사항

- 원본 HTML에서 DAY 2개, 일정 11개 및 원본 상태 필드 보존.
- 공개 배포 HTML에서 원본 여행 일정과 기존 내장 Gemini 비밀 키 제거.
- 상태 분리/복원 및 단일 일정 변경 감지, 독립 HTML 원본 데이터 일치.
- HTML 스크립트, Firebase 모듈, Functions JavaScript 문법 검사.
- 공식 Firestore Emulator 1.23.0 + Java 25를 이용한 실제 Security Rules 실행 검증.
- 익명 사용자 및 Google 외 인증 방식 거부, 비참여자 여행 조회/권한 임의 등록 거부.
- 소유자의 초기 2일·11개 일정 가져오기, 초대 생성, 로그인한 정확한 링크 소지자의 대기 초대 조회.
- 비참여자 초대 목록 조회 및 단독 초대 소비 거부.
- 동시에 같은 초대를 수락한 두 사용자 중 단 한 명 성공, 나머지 접근 및 토큰 재사용 차단.
- 최대 인원 이후 추가 초대를 생성할 수 없음.
- 승인된 편집자 항목 생성 및 직접 루트 revision 없는 쓰기 차단.
- 임의 상태 필드 삽입 거부, 서로 다른 두 항목의 수정 성공, 동일 항목의 오래된 revision 수정 차단.
- 편집자가 소유자 제거 못 함, 소유자 편집자 제거 성공, 제거된 사용자 데이터 접근 거부.
- 편집자 제거 후 만료 초대 생성, 만료 초대 읽기·수락 거부, 소유자가 만료 처리 성공.
- 실제 GitHub Pages 배포 URL에서 HTTP 200, Rev.3.0.1 확인.
- 실제 Chrome에서 원본과 독립 백업의 여행 제목, DAY, 일정 건수, 비용·정산 계산 결과 및 날씨 도시 일치 확인.
- 실제 배포 페이지의 비로그인 Google 로그인 화면, 여행 데이터 0개, 잠금 상태 확인.
- 390px 모바일 화면에서 로그인 버튼과 접근 잠금 표시, 수평 오버플로우 없음 확인.
- 운영 Firebase에 검증된 Firestore Rules 게시 및 실제 Google 소유자 로그인 성공.
- 운영 Firestore에서 소유자 여행 목록이 비어 있음을 확인한 후 원본 데이터 2일·11개 일정 최초 등록 성공.
- 실제 브라우저에서 DAY 1 메모 수정, 서버 저장 완료, 새로고침 후 수정값 수신 확인. 원본 메모로 복원하고 다시 새로고침하여 원래 값과 11개 일정이 유지되는지 확인.

## 재현

```powershell
node test-local.cjs
node --check public/firestore-service.js
node --check public/collaboration.js
node --check public/ai-service.js
```

소스 폴더의 test-firestore.cjs는 127.0.0.1:8188의 demo-travel-scheduler Firestore Emulator에서 실행된다. 실제 Google 계정이나 운영 Firestore 데이터는 사용하지 않는다. 로컬 도구 및 원본 데이터는 private/ 아래에 보관한다.

## 운영 검증 대기

- Firebase Console에서 최신 firestore.rules 게시 및 소유자 데이터 읽기·쓰기 확인 완료.
- GitHub Pages `main / (root)` 발행 및 URL HTTP 200 검증 완료.
- 소유자 본인 실제 로그인, 원본 데이터 가져오기, 저장 및 재접속 검증 완료. 별도 Google 계정 초대 수락 및 실시간 공동 편집은 사용자 요청으로 보류.
- Firebase AI Logic 및 App Check는 사용자 요청에 따라 후속 설정으로 둔다. 따라서 클라우드 Gemini 실제 응답 검증은 아직 수행하지 않았다.
- 모바일 및 원본 UI 기능별 회귀 검증.

