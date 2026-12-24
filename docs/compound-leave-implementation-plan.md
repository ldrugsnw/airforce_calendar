# 복합 휴가 등록 구현 및 검증

## 브랜치와 작업 상태

- 기존 캘린더 UX 개선 커밋 `46d5c24`를 기준으로 `feature/compound-leave`에서 구현했다.
- 이번 변경은 복합 휴가를 한 번에 등록하는 범위다. 등록 후에는 기존 상세 화면에서 개별 구간을 수정하거나 취소한다.
- DB 마이그레이션은 로컬 Supabase에서 검증했다. 운영 DB 마이그레이션, `main` 병합, 운영 배포는 별도 작업으로 남겨뒀다.

## 사용자 흐름

1. 기존 캘린더에서 시작일과 종료일을 고른다. 월을 이동해도 시작일을 유지하며, 하루 휴가는 같은 날짜를 두 번 눌러 선택한다. 양 끝 날짜를 선택하면 전체 기간에 이미 등록된 휴가나 외출이 있는지 확인하고 `계속` 단계에서 안내한다.
2. 캘린더 아래 기존 등록 패널에 `총 15일 · 미배정 15일`과 보유 휴가별 잔여 일수를 표시한다. 보유 휴가를 고르면 미배정 일수와 해당 휴가의 잔여 일수 중 작은 값을 기본 배정한다. 한 항목으로 기간을 채울 수 있으면 일수 입력 없이 바로 저장할 수 있다.
3. 각 배정 행에 일수와 자동 계산한 날짜를 표시한다. 위·아래 이동과 삭제를 지원하며, 변경할 때마다 구간 날짜와 잔여 일수를 다시 계산한다. 같은 종류의 보유 휴가가 여러 건이면 사유와 잔여 일수로 구분하고, 같은 보유 휴가를 여러 구간에 사용하면 일수를 합산해 차감한다.
4. 같은 패널에서 전체 구성을 확인하고 한 번에 저장한다. 미배정이 0일이고 일정 충돌이나 잔여 초과가 없을 때 저장을 활성화한다. 기존 캘린더의 색상과 라이트·다크 스타일을 사용하고, 배정과 확인을 한 패널에 배치해 모바일에서 입력과 스크롤을 줄인다.

### 12월 18일 ~ 다음 해 1월 1일 예시

| 보유 휴가 | 일수 | 자동 계산 구간 |
| --- | ---: | --- |
| 공가 | 1일 | 12월 18일 |
| 성과제 | 4일 | 12월 19일 ~ 12월 22일 |
| 위로휴가 | 7일 | 12월 23일 ~ 12월 29일 |
| 연가 | 3일 | 12월 30일 ~ 다음 해 1월 1일 |
| **합계** | **15일** | **미배정 0일** |

시작일과 종료일, 주말과 공휴일을 모두 포함하는 기존 계산 규칙을 유지한다. 구간 종료일은 시작일에 `배정 일수 - 1`을 더한 날짜이고, 다음 구간은 그 다음 날 시작한다. 월·연도 경계는 기존 날짜 함수로 처리한다. [날짜 계산](../src/domain/calendarDate.ts) · [휴가 사용 규칙](../src/domain/leaveUsage.ts)

## DB 모델과 RPC

`leave_usages`는 보유 휴가 ID와 날짜 범위를 구간마다 한 행에 저장한다. 홈과 캘린더 상세에서는 날짜가 인접한 활성 사용 기록을 기존 연속 일정 로직으로 표시한다. 호출당 한 행을 저장하는 `leaveUsage/create`를 구간마다 실행하면 중간 실패 시 일부가 커밋될 수 있어, 등록 화면은 단일 구간과 복수 구간에 같은 `leaveUsage/register` 작업을 사용한다. [기본 스키마와 저장 RPC](../supabase/migrations/202608240001_server_foundation.sql) · [연속 휴가 계산](../src/domain/leaveUsage.ts)

## 저장 설계 결정

**휴가 사용 테이블과 RPC 시그니처를 유지하고 `api_mutate_app`에 일괄 등록 작업을 추가한다.** 요청 ID가 다른 배정에 재사용되지 않도록 기존 요청 기록 테이블에 두 열을 추가한다. [로컬 SQL 마이그레이션](../supabase/migrations/202612140001_compound_leave_registration.sql)

- **원자성.** RPC에 전체 시작일·종료일과 순서대로 정렬된 `구간 ID`, `보유 휴가 ID`, `배정 일수`를 넘긴다. 서버의 기존 계정별 잠금 아래에서 각 구간의 날짜를 다시 계산하고, 전체 기간이 정확히 채워졌는지와 보유 휴가 소유권을 확인한다. 모든 구간을 삽입한 뒤 기존 `app_validate_state`로 저장된 휴가·외출과의 충돌 및 보유 휴가별 누적 사용량을 검증한다. 실패하면 모든 구간을 롤백한다. 성공하면 같은 트랜잭션에 요청 기록을 남기고 최신 스냅샷을 반환한다. [서버 상태 검증](../supabase/migrations/202610040004_rpc_access_hardening.sql)
- **중복 저장 방지.** 저장 중에는 재클릭을 막고, 응답을 받지 못한 제출을 재시도할 때는 최초 요청 ID와 구간 ID를 그대로 사용한다. `mutation_requests`에는 순서가 포함된 요청 내용의 해시와 검증 실패 코드를 기록한다. 서버는 성공과 검증 실패 모두 같은 요청의 결과를 재사용하며, 같은 ID로 배정 내용을 바꾸면 거부한다. 검증 실패 시 휴가 구간은 전부 롤백하고 요청 결과 기록만 남긴다. [저장소 요청 매핑](../src/server/appRepository.ts)
- **실패 후 입력 유지.** 서버 또는 브라우저 저장 오류가 발생해도 선택 기간, 배정 순서, 보유 휴가, 일수를 유지한다. 서버 응답이 유실된 경우에는 같은 배정을 같은 요청 ID로 재시도한다. 서버가 검증 실패를 반환한 경우에는 오류를 해결한 뒤 새 요청 ID로 다시 제출할 수 있다. [캘린더 등록 처리](../src/pages/CalendarPage.tsx)
- **로컬 저장.** 전체 구간을 한 번의 상태 변경으로 만들고 `localStorage`에 한 번 기록한다. 기록에 성공한 뒤 메모리 상태와 화면을 갱신한다. [상태 공급자](../src/store/AppStateProvider.tsx) · [로컬 저장](../src/store/appStorage.ts)
- **그룹 ID.** 기존 화면은 인접 날짜를 기준으로 연속 일정을 표시한다. 최초 등록 묶음을 영구히 식별할 필요가 생기면 그룹 ID와 묶음별 수정·취소 규칙을 함께 설계한다.

## 주요 변경 파일

| 영역 | 파일 | 변경 내용 |
| --- | --- | --- |
| 캘린더와 배정 패널 | [CalendarPage.tsx](../src/pages/CalendarPage.tsx), [LeaveUsageCreateForm.tsx](../src/components/LeaveUsageCreateForm.tsx), [LeaveGrantSelect.tsx](../src/components/LeaveGrantSelect.tsx) | 전체 기간 사전 검증, 배정 목록과 순서 변경·삭제, 잔여 표시, 저장 상태 |
| 날짜와 상태 | [leaveUsage.ts](../src/domain/leaveUsage.ts), [appReducer.ts](../src/store/appReducer.ts), [AppStateProvider.tsx](../src/store/AppStateProvider.tsx) | 배정 구간과 잔여 계산, 일괄 액션, 로컬 저장 결과 반영 |
| 서버 저장 | [appRepository.ts](../src/server/appRepository.ts), [supabase/migrations](../supabase/migrations) | 일괄 요청과 재시도 ID 전달, RPC 작업 분기 추가 |
| 검증 | [CalendarPage.test.tsx](../src/pages/CalendarPage.test.tsx), [App.server.test.tsx](../src/app/App.server.test.tsx), [leaveUsage.test.ts](../src/domain/leaveUsage.test.ts), [compound_leave_registration.sql](../supabase/tests/compound_leave_registration.sql) | 화면·도메인 회귀 및 DB 트랜잭션 검증 |

## 사용자 테스트와 롤백 검증

- **사용자 직접 테스트.** 사용자가 복합 휴가 등록과 기존 기능이 모두 정상 작동한다고 확인했다.
- **모바일 브라우저 확인.** Chromium의 360px 화면에서 라이트 모드와 다크 모드로 각각 12월 18일부터 다음 해 1월 1일까지 네 구간을 등록했다. 두 모드 모두 가로 넘침과 브라우저 오류 없이 4행을 저장했다.
- **네 구간 pgTAP 확인.** 네 번째 삽입에서 실제 기본 키 충돌이 발생했을 때 앞 세 행이 모두 롤백되고 네 종류의 잔여 일수가 유지됐다. 충돌을 제거한 뒤 같은 구성을 새 요청으로 보내 4행이 저장되고 배정 일수가 한 번씩 차감되는 것을 확인했다. 로컬 검증 11개가 통과했다. [실행 로그와 잔여 일수 비교](compound-leave-rollback-verification.md)

## 최종 회귀 테스트

2026년 12월 14일 `feature/compound-leave`의 커밋 전 변경 사항을 검증했다.

| 검증 | 결과 |
| --- | --- |
| `npm test` | 20개 파일, 168개 통과 |
| 로컬 Supabase 서버 온보딩 통합 테스트 | 기본 실행에서 건너뛰는 1개 파일의 4개 테스트를 로컬 Auth·API에 연결해 별도로 실행했고 모두 통과 |
| `npm run test:db -- --local` | 6개 SQL 파일, pgTAP 103개 통과. 복합 등록 SQL의 18개 검증 포함 |
| 네 번째 구간 기본 키 충돌 재검증 | 별도 pgTAP 11개 통과. 종료 시 테스트 트랜잭션 롤백 |
| `npm run build`, `npm run lint` | 모두 통과 |

로컬 서버 통합 테스트는 CLI가 지정한 PostgREST v17.1 이미지를 레지스트리에서 가져올 수 없어, 같은 로컬 DB와 Auth에 PostgREST v16.1을 연결해 실행했다.
