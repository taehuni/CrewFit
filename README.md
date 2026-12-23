<img src="client/public/crewfit-mark.svg" width="64" alt="CrewFit">

# CrewFit

**한 주 동안 얼마나 운동했고, 다음 주에는 무엇을 바꾸면 좋을까?**

CrewFit은 운동과 식단을 기록하고, 목표를 기준으로 AI 코칭을 받아 함께 운동할 크루를 찾는 서비스입니다. 2인 캡스톤 프로젝트로 개발했습니다.

[GPS·자세 측정·Android 연동 보기](https://github.com/taehuni/CrewFit/tree/render_test#readme) · [개발 계획](docs/개발계획.md) · [설계 결정 기록](https://github.com/taehuni/CrewFit/blob/render_test/docs/architecture/decisions.md)

> 기본 브랜치 `dev_min`에는 운동·식단 기록, 목표, 기간별 코칭, 크루 탐색·생성·상세 화면이 담겨 있습니다. GPS 기록, 자세 측정, 피드와 Android 연동은 위의 `render_test` 브랜치에서 확인할 수 있습니다.

## 사용 흐름

| 사용자가 하는 일 | 서비스 동작 |
|---|---|
| 운동과 식단 기록 | 러닝·걷기·자전거·수영·헬스·기타 중 종목을 선택하고 운동 내역과 식단을 기록합니다. |
| 목표 점검 | 대시보드에서 주간 운동량과 목표 달성 상황을 확인합니다. |
| 코칭 요청 | 일·주·월 단위로 기간을 고르고 피드백을 요청합니다. 이전에 받은 코칭도 다시 읽을 수 있습니다. |
| 크루 탐색 | 종목별로 크루를 찾고 지역과 활동 요일을 확인하거나 직접 크루를 만듭니다. |

## 민태훈이 맡은 일

- **기획과 역할 조율** — 요구사항, 개발 일정, 데이터 구조와 API 명세를 정리했습니다. 두 사람이 화면과 서버 작업을 나눠 진행할 수 있도록 공통 라우팅과 디자인 시스템을 먼저 구성했습니다.
- **백엔드와 DB** — Supabase 사용자 세션을 서버에서 확인하고, 사용자별 데이터 접근 범위를 PostgreSQL의 행 수준 보안 정책(RLS)으로 정의했습니다.
- **AI 코칭** — 기간별 기록을 집계하고, 코칭 요청부터 결과 저장과 이력 조회까지 연결했습니다.

[개발 분담 기록](docs/개발계획.md) · [DB 스키마](server/config/schema.sql) · [코칭 구현 커밋](https://github.com/taehuni/CrewFit/commit/d466ad0acf150096ee18312cbf41ee7e0816f3f6)

## 설계 사례 · 같은 기간을 열 때마다 AI를 호출해야 할까?

이번 주 코칭을 다시 읽으려고 화면을 열 때마다 새 답변이 생성되면, 기존 조언을 찾기 어렵고 같은 기록으로 API를 반복 호출하게 됩니다. CrewFit은 **저장된 결과를 읽는 시점과 새 코칭을 요청하는 시점**을 구분했습니다.

| 상황 | 처리 방식 |
|---|---|
| 화면에 들어오거나 기간을 변경함 | 해당 기간에 저장된 코칭을 조회합니다. |
| 같은 조건으로 피드백을 다시 요청함 | 입력 내용·코칭 지침·모델을 비교해 같으면 저장된 답변을 반환합니다. |
| 같은 사용자가 같은 기간에 연속으로 요청함 | 한 서버 프로세스 안에서 진행 중인 작업을 공유합니다. |
| 사용자가 직접 다시 생성을 선택함 | 기간별 재생성을 최대 세 번 허용하고 이전 답변은 이력으로 보관합니다. |

동시 요청은 서버 메모리에서 관리합니다. 여러 서버 인스턴스에 요청이 나뉘면 같은 작업이 각각 실행될 수 있습니다.

[요청 처리 코드](https://github.com/taehuni/CrewFit/blob/render_test/server/services/feedback.js) · [캐시·중복 요청·실패 처리 테스트](https://github.com/taehuni/CrewFit/blob/render_test/server/services/feedback.test.js) · [생성 이력 저장 구조](server/config/migrations/20260921_feedback_history.sql)

## 기술 구성

- **클라이언트** · React, Vite, TanStack Query, React Router
- **서버** · Node.js, Express, OpenAI Responses API
- **데이터와 인증** · Supabase, PostgreSQL, Auth, Storage

## 코칭 로직 테스트

아래 명령은 현재 브랜치(`dev_min`)의 테스트를 실행합니다. [확장 버전의 테스트](https://github.com/taehuni/CrewFit/blob/render_test/server/services/feedback.test.js)는 `render_test`에서 확인할 수 있습니다.

Node.js 22 이상에서 저장소 루트를 기준으로 실행합니다.

```bash
cd server
npm install
node --test services/feedback.test.js services/llm.test.js
```

테스트에서는 외부 호출을 모의 응답으로 대체합니다. 실제 계정의 데이터 접근 권한과 저장 결과는 별도 DB 환경에서 확인해야 합니다.
