-- 시니어퓨처 자체 강의실(LMS) DB 표 — Supabase(Postgres) SQL 편집기에 그대로 붙여 넣어요.
-- 모든 표는 서버(Edge Function, service_role 키)만 읽고 써요. 브라우저가 직접 못 보게 RLS 를 켜고 정책은 두지 않아요.

create table if not exists members (
  code text primary key,            -- 아임웹 회원 코드
  name text, email text, phone text,
  created_at timestamptz not null default now()
);

create table if not exists courses (
  id uuid primary key,
  title text not null,
  summary text not null default '',
  thumb text not null default '',   -- 썸네일 주소(16:9)
  product_no int,                   -- 연결된 아임웹 상품 번호 (상품 1개 = 강좌 1개)
  days int,                         -- 수강 기간(일). 비우면 기간 제한 없음
  published boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists courses_product on courses(product_no);

create table if not exists lessons (
  id uuid primary key,
  course_id uuid not null references courses(id),
  sort int not null default 0,
  title text not null,
  summary text not null default '',
  vimeo_id text not null default '',
  duration int not null default 0,  -- 초
  published boolean not null default true,
  preview boolean not null default false,  -- 수강 전에도 볼 수 있는 맛보기
  created_at timestamptz not null default now()
);
create index if not exists lessons_course on lessons(course_id, sort);

create table if not exists enrollments (
  id uuid primary key,
  member_code text not null references members(code),
  course_id uuid not null references courses(id),
  status text not null default 'active',   -- active | canceled | expired
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  order_no text,
  source text not null default 'order',    -- order | manual
  created_at timestamptz not null default now()
);
create index if not exists enroll_member on enrollments(member_code);
create index if not exists enroll_course on enrollments(course_id);
create index if not exists enroll_order on enrollments(order_no);

create table if not exists progress (
  member_code text not null references members(code),
  lesson_id uuid not null references lessons(id),
  position int not null default 0,   -- 마지막 위치(초)
  watched int not null default 0,    -- 실제 본 시간(초)
  done boolean not null default false,
  done_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (member_code, lesson_id)
);

create table if not exists comments (
  id uuid primary key,
  lesson_id uuid not null references lessons(id),
  member_code text not null references members(code),
  kind text not null default 'comment',    -- comment | qa
  body text not null,
  answer text,                              -- Q&A 답변(관리자)
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists comments_lesson on comments(lesson_id, created_at);

create table if not exists order_events (
  id uuid primary key,
  payload jsonb not null,
  result text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists admin_log (
  id uuid primary key,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- 수료 시험: 강좌에 문제를 붙여요. quiz = [{ "q": "문제", "options": ["보기1","보기2"], "answer": 0 }]
alter table courses add column if not exists quiz jsonb;
alter table courses add column if not exists pass_score int not null default 60;

-- 강의 자료: materials = [{ "title": "자료 이름", "url": "https://…" }] (수강 중인 사람에게만 내려가요)
alter table courses add column if not exists materials jsonb;
-- 강좌 카테고리(한 강좌에 하나, 비우면 없음). 손님 강좌 목록에서 골라 볼 수 있어요
alter table courses add column if not exists category text;
-- 예약 공개: 공개로 해 두고 이 시각을 넣으면 그때부터 손님에게 보여요(비우면 바로 공개)
alter table courses add column if not exists open_at timestamptz;

-- 런런과 같은 운영 기능(12/5): 노출 섹션, 정원, 승인제, 그룹별 공개. enrollments.status 에 pending(승인 대기)이 더해져요
alter table courses add column if not exists section text;
alter table courses add column if not exists capacity int;
alter table courses add column if not exists approval boolean not null default false;
alter table courses add column if not exists groups jsonb;            -- ["그룹 이름 또는 코드", …] 비우면 모두에게
alter table members add column if not exists groups jsonb;            -- 로그인할 때 아임웹에서 받아 둔 회원 그룹
-- 자료를 누가 열어 봤는지(회원·자료마다 한 줄)
create table if not exists material_opens (
  member_code text not null references members(code),
  course_id uuid not null references courses(id),
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (member_code, course_id, title)
);
alter table material_opens enable row level security;
-- SQL 편집기로 만든 새 표는 서버 역할에 권한이 안 붙는 경우가 있어요(12/5 실제 서버에서 저장 500 → 이 줄로 해결)
grant all on material_opens to service_role;

-- 런런과 같게(12/6): 기수(강좌의 '지금 기수'가 새 수강 등록에 붙어요), 수강 신청형 강좌. enrollments.source 에 group(그룹 자동)·apply(신청)가 더해져요
alter table courses add column if not exists cohort text;
alter table courses add column if not exists apply_open boolean not null default false;
alter table enrollments add column if not exists cohort text;
-- 강의 자료 파일은 과제 파일과 같은 비공개 버킷(lms-tasks)의 materials/ 아래에 둬요(PDF·사진, 10MB 까지)
create table if not exists quiz_results (
  member_code text not null references members(code),
  course_id uuid not null references courses(id),
  score int not null default 0,
  passed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (member_code, course_id)
);

create table if not exists assignments (
  id uuid primary key,
  course_id uuid not null references courses(id),
  sort int not null default 0,
  title text not null,
  body text not null default '',
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists assignments_course on assignments(course_id, sort);
alter table assignments add column if not exists kind text not null default 'text';   -- text 글 | link 링크 | photo 사진·파일(올린 주소)
alter table assignments add column if not exists due_at timestamptz;                  -- 마감(지나서 내면 지각 표시)

create table if not exists submissions (
  assignment_id uuid not null references assignments(id),
  member_code text not null references members(code),
  body text not null default '',
  link text not null default '',
  status text not null default 'submitted',   -- submitted | passed | returned
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (assignment_id, member_code)
);
alter table submissions add column if not exists late boolean not null default false;
-- 과제 파일(사진·PDF, 10MB 까지): 비공개 버킷에 두고 서버가 내주는 서명 주소로만 올리고 봐요. file = 버킷 안 경로
alter table submissions add column if not exists file text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lms-tasks', 'lms-tasks', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) on conflict (id) do nothing;

-- 서버 설정·아임웹 토큰(갱신할 때마다 바뀌어 DB 에 둬요). 브라우저에서는 못 읽어요.
create table if not exists settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table settings enable row level security;
alter table quiz_results enable row level security;
alter table assignments enable row level security;
alter table submissions enable row level security;
alter table members enable row level security;
alter table courses enable row level security;
alter table lessons enable row level security;
alter table enrollments enable row level security;
alter table progress enable row level security;
alter table comments enable row level security;
alter table order_events enable row level security;
alter table admin_log enable row level security;

-- 강좌 옵션(12/6, 런런과 같게): { mode:'seq' 순차 수강, done_rate 수료 기준 완료율, show_count 수강생 수 표시, cert 수료증 발급, need_tasks 과제 필수, free_count 무료 공개 강의 수, cert_tpl 강좌별 수료증 }
alter table courses add column if not exists opts jsonb;
-- 12/6 과제 문제·점수(런런과 같게): 문제·배점·합격 기준은 assignments.opts, 수강생 답과 점수는 submissions
alter table assignments add column if not exists opts jsonb;
alter table submissions add column if not exists answers jsonb;
alter table submissions add column if not exists score int;

-- ── 12/26 결함 수정(F1). 실제 서버에는 새 서버 코드를 올리기 '전에' 아래를 먼저 실행해요(문서 F1-서버-수정.md 의 확인 질의 먼저) ──
-- 관리자가 손으로 바꾼 수강 줄 표시: 주문 취소·그룹 자동 처리가 이 줄은 건드리지 않아요
alter table enrollments add column if not exists locked boolean not null default false;
-- 강의·과제·댓글 지우기(보관): 지운 때. 비우면 되살아나요
alter table lessons add column if not exists deleted_at timestamptz;
alter table assignments add column if not exists deleted_at timestamptz;
alter table comments add column if not exists deleted_at timestamptz;
-- 수료증 발급 기록: 한 번 받으면 수강 기간이 끝나거나 강좌가 비공개가 돼도 번호·날짜가 그대로예요
create table if not exists certificates (
  member_code text not null references members(code),
  course_id uuid not null references courses(id),
  no text not null,                    -- SF-YYYYMMDD(한국 날짜)-코드
  title text not null default '',      -- 발급 때의 강좌 이름
  issued_at timestamptz not null,      -- 수료한 때(마지막 강의를 끝낸 시각)
  created_at timestamptz not null default now(),
  primary key (member_code, course_id)
);
alter table certificates enable row level security;
grant all on certificates to service_role;
-- 한 회원은 한 강좌에 '수강 중·승인 대기' 줄이 하나뿐(동시에 온 요청·손 등록이 겹쳐도 두 줄이 안 생겨요). enrollments.status 에 extended(재구매로 기간을 늘린 기록)가 더해져요
create unique index if not exists enroll_one_live on enrollments(member_code, course_id) where status in ('active', 'pending');
-- 같은 주문은 한 강좌에 한 번만 등록
create unique index if not exists enroll_order_once on enrollments(order_no, course_id) where source = 'order' and order_no is not null;
-- 상품 1개 = 강좌 1개(지운 강좌 제외)
create unique index if not exists courses_product_one on courses(product_no) where product_no is not null and coalesce((opts->>'deleted')::boolean, false) = false;
