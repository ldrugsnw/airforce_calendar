# 복합 휴가 네 구간 롤백 검증

2026년 12월 14일, `feature/compound-leave`의 로컬 Supabase에서 pgTAP 검증 11개가 모두 통과했다. 운영 DB 접근과 원격 마이그레이션 실행은 없었다.

## 검증 결과

| 확인 항목 | 결과 |
| --- | --- |
| 네 번째 구간에서 저장 실패 | 마지막 구간의 사용 기록 ID를 테스트용 취소 기록으로 미리 점유해 `leave_usages` 기본 키 충돌을 일으켰다. RPC는 `ok: false`, `INVALID_LEAVE_REGISTRATION`을 반환했다. |
| 앞 세 구간 전체 롤백 | 네 번째 삽입 직전 같은 RPC 트랜잭션에서 앞 세 행이 존재했다. 실패 반환 후 세 구간의 ID를 직접 조회한 결과는 **0행**이었고, 테스트 계정의 활성 사용 기록도 **0행**이었다. |
| 보유 휴가 잔여 일수 유지 | 각 보유 일수에서 취소되지 않은 사용 기록의 포함 일수를 합산해 뺐다. 네 종류 모두 실패 전후 값이 일치했다. |
| 원인 제거 후 정상 등록 | 충돌을 일으킨 테스트용 취소 기록을 지우고, 같은 배정을 새 요청 ID로 제출했다. RPC는 `ok: true`를 반환했고, DB와 반환 스냅샷 모두 휴가 구간 **4행**을 확인했다. |

## 구간과 잔여 일수

| 휴가 | 배정 | 성공 시 저장된 구간 | 실패 전 잔여 | 실패 직후 잔여 | 성공 후 잔여 |
| --- | ---: | --- | ---: | ---: | ---: |
| 공가 | 1일 | 2026-12-18 | 10일 | 10일 | 9일 |
| 성과제 | 4일 | 2026-12-19 ~ 2026-12-22 | 8일 | 8일 | 4일 |
| 위로휴가 | 7일 | 2026-12-23 ~ 2026-12-29 | 12일 | 12일 | 5일 |
| 연가 | 3일 | 2026-12-30 ~ 2027-01-01 | 20일 | 20일 | 17일 |

## 실행 근거

테스트 계정의 인증 역할로 `api_mutate_app`의 `leaveUsage/register`를 호출했다. 네 번째 행의 삽입 직전에 실행되는 테스트 트리거는 앞 세 행의 개수만 확인했다. 실제 삽입 실패는 기본 키 제약 조건에서 발생했다. RPC는 이 오류를 `INVALID_LEAVE_REGISTRATION`으로 변환하면서 구간 삽입을 롤백했다. [RPC 구현](../supabase/migrations/202612140001_compound_leave_registration.sql)

```text
NOTICE:  Fourth INSERT reached. Preceding rows visible inside RPC: 3
ok 2 - fourth INSERT fails the whole request
ok 3 - RPC translates the primary key violation to INVALID_LEAVE_REGISTRATION
ok 4 - all three previously inserted rows are rolled back
ok 5 - no active rows remain after the failed request
ok 6 - all four grant balances are unchanged
ok 7 - the same allocation saves under a new request ID after removing the collision
ok 8 - exactly four active usage rows are saved
ok 9 - success snapshot returns exactly four usage rows
ok 10 - the saved dates are continuous across the year boundary
ok 11 - each grant balance is reduced by the allocation exactly once
ROLLBACK
```

검증 전체를 감싼 트랜잭션을 마지막에 롤백했다. 종료 후 재조회에서 테스트 계정, 해당 계정의 휴가 사용 기록, 테스트 트리거가 각각 0건이었다.
