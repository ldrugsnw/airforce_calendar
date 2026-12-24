# 공군 휴가 캘린더

공군 장병이 여러 종류의 보유 휴가와 사용 일정을 한곳에서 관리하고, 남은 휴가와 다음 휴가까지의 D-day를 확인할 수 있는 모바일 중심 웹 서비스입니다.

**배포 주소:** [airforce-calendar.vercel.app](https://airforce-calendar.vercel.app/)

## 프로젝트 소개

군 복무 중에는 연가뿐 아니라 포상휴가, 위로휴가, 공가처럼 서로 다른 종류의 휴가를 관리해야 합니다. 메모나 일반 캘린더만으로는 어떤 휴가를 얼마나 보유하고 있는지, 예정된 일정을 제외하면 실제로 며칠을 더 사용할 수 있는지 한눈에 파악하기 어렵습니다.

공군 휴가 캘린더는 **획득한 휴가**와 **사용할 일정**을 연결해 잔여 일수를 자동으로 계산합니다. 달력에서 휴가와 외출 일정을 관리하고, 홈에서 현재 휴가 상태와 다음 휴가까지 남은 날짜를 빠르게 확인할 수 있습니다.

## 주요 기능

- 연가, 포상휴가, 위로휴가, 공가, 청원휴가, 성과제 및 기타 휴가 등록
- 휴가별 총 획득·사용 완료·사용 예정·사용 가능 일수 자동 계산
- 월간 달력에서 휴가 기간 선택 및 일정 등록·수정·취소
- 서로 이어지는 여러 휴가 기록을 하나의 연속 일정으로 구성
- 현재 휴가 상태와 다음 휴가까지의 D-day 표시
- 휴가 잔여 일수에 영향을 주지 않는 외출 일정 관리
- 휴가 종류별 색상과 범례를 이용한 일정 구분
- Google 로그인 및 사용자별 데이터 저장
- 동일 계정으로 여러 기기에서 기록 확인
- 네트워크 연결이 없을 때 마지막 동기화 데이터 읽기 지원

## 사용 흐름

1. Google 계정으로 로그인합니다.
2. `내 휴가`에서 획득한 휴가의 종류와 일수를 등록합니다.
3. `달력`에서 사용할 날짜와 보유 휴가를 선택해 일정을 저장합니다.
4. 자동으로 계산된 잔여 일수와 달력 일정을 확인합니다.
5. `홈`에서 다음 휴가의 D-day, 전체 기간과 휴가 구성을 확인합니다.

## 구현에서 고민한 점

### 날짜와 잔여 일수의 일관성

휴가 일정은 시작일과 종료일을 모두 포함하며 주말과 공휴일도 사용 일수에 포함합니다. 화면마다 서로 다른 결과가 나오지 않도록 날짜 검증, 일수 계산, 일정 상태와 D-day 계산을 순수 함수로 분리하고 테스트했습니다. 오늘 날짜는 대한민국 표준시(KST)를 기준으로 판단합니다.

### 연결된 휴가 일정 표현

서로 다른 종류의 휴가를 연속해서 사용하는 경우, 각각의 보유 휴가와 사용 기록은 독립적으로 유지하면서 사용자에게는 하나의 연속된 휴가 일정으로 보여줍니다. 덕분에 `연가 3일 + 위로휴가 2일`과 같이 실제 휴가 구성을 확인할 수 있습니다.

### 사용자별 데이터 보호와 동기화

Supabase Row Level Security로 로그인한 사용자가 자신의 데이터만 조회할 수 있도록 구성했습니다. 데이터 변경은 서버 RPC를 통해 처리하며, 요청 식별자를 이용한 중복 변경 방지와 revision 기반 충돌 검사를 적용했습니다. 서버에 연결할 수 없을 때는 사용자별로 저장된 마지막 동기화 데이터를 읽기 전용으로 제공합니다.

### 기존 로컬 데이터 보존

서버 기능을 도입하기 전 브라우저에 저장된 기록이 있다면, 서버 계정이 비어 있을 때 사용자의 동의를 받아 이전할 수 있도록 설계했습니다. 이전이 완료되기 전에는 원본을 삭제하지 않으며, 일정 기간 복구할 수 있는 로컬 백업을 남깁니다.

## 향후 개선 방향

현재는 공군 장병의 휴가 관리 흐름을 기준으로 제작했습니다. 앞으로는 계정을 생성할 때 **육군·해군·공군·해병대 중 소속 군을 선택**하고, 선택한 군에 맞는 휴가 관리 경험을 제공하는 방향으로 확장하고자 합니다.

군별 휴가 항목과 기준은 복무 조건이나 개인에 따라 다를 수 있으므로, 실제 사용자 피드백과 공식 기준을 확인하며 구체화할 예정입니다.

## 기술 스택

- React 19
- TypeScript
- Vite
- React Router
- React Context + `useReducer`
- Tailwind CSS
- Supabase Auth · PostgreSQL · Row Level Security · RPC
- Vitest · React Testing Library
- Vercel

## 로컬 실행

```bash
npm install
npm run dev
```

Supabase 환경 변수가 없으면 브라우저 `localStorage`를 사용하는 로컬 모드로 실행됩니다.

Google 로그인과 사용자별 서버 저장을 사용하려면 `.env.example`을 참고해 `.env`를 설정합니다.

```env
VITE_SUPABASE_URL=your-supabase-url
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

브라우저 환경 변수에는 secret 또는 service-role key를 저장하지 않습니다.

## 로컬 Supabase 실행

Docker가 실행 중인 환경에서 다음 명령으로 로컬 스키마와 데이터베이스 테스트를 확인할 수 있습니다.

```bash
npm run supabase:start
npm run supabase:reset
npm run test:db
```

서버 모드에서 Google 로그인을 사용하려면 Supabase Auth의 Google Provider와 Google Cloud 웹 OAuth 클라이언트 설정이 필요합니다.

## 검증

```bash
npm run lint
npm test
npm run build
npm run test:db
```

실제 로컬 Supabase를 사용하는 서버 통합 테스트는 `AIRFORCE_LOCAL_SUPABASE_STATUS`에
`supabase status -o json`의 출력 파일 경로를 지정해 실행합니다. 이 파일에는 로컬 관리자 키가 포함되므로
저장소 밖에 보관합니다. 격리된 스택을 사용하는 경우 `AIRFORCE_LOCAL_SUPABASE_PROJECT_ID`에
해당 스택의 `project_id`를 지정합니다. 생략하면 저장소의 `supabase/config.toml` 설정을 사용합니다.
테스트는 계정을 만들기 전에 상태 파일의 로컬 API·DB 포트가 해당 Docker 프로젝트와
일치하는지 확인합니다. 대상이 일치하지 않거나 확인할 수 없으면 테스트를 중단합니다.

## 배포

Vercel에서 Framework Preset은 `Vite`, Build Command는 `npm run build`, Output Directory는 `dist`를 사용합니다. `VITE_SUPABASE_URL`과 `VITE_SUPABASE_PUBLISHABLE_KEY`를 배포 환경 변수로 설정해야 합니다.

`vercel.json`은 `/calendar`, `/leave` 같은 경로로 직접 접근하거나 새로고침해도 SPA가 정상적으로 열리도록 구성되어 있습니다.
