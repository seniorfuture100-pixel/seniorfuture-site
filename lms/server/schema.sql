-- 시니어퓨처 자체 강의실(LMS) DB 표 — Supabase(Postgres) SQL 편집기에 그대로 붙여 넣어요.
-- 새 DB 에도, 이미 쓰고 있는 DB 에도 '이 파일 전체'를 한 번 실행하면 돼요. 이미 있는 것은 건너뛰어서 여러 번 실행해도 안전하고, 자료를 지우거나 고치지 않아요.
-- 순서: ① 이 파일 실행 → ② 새 서버 코드 배포(반대로 하면 새 칸이 없어 저장이 실패해요). 맨 아래 표에서 결과를 확인해요.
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

-- ── 12/26 결함 수정 ──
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
-- 수강이 닫힌 까닭: closed = refund 취소·환불 | rejected 신청 거절 | removed 관리자가 제외 | group 그룹에서 빠짐(수강생에게 안내), reason = 관리자가 적은 메모(관리자만 봐요)
alter table enrollments add column if not exists closed text;
alter table enrollments add column if not exists reason text;
-- 댓글·질문 사진(버킷 안 경로, 3장까지 줄바꿈으로 이음)과 고친 때('수정됨' 표시)
alter table comments add column if not exists image_path text;
alter table comments add column if not exists edited_at timestamptz;

-- 아래 고유 조건을 걸기 전에 겹친 줄이 있는지 먼저 봐요. 있으면 여기서 멈추고(아무것도 안 바뀌어요) 몇 건인지 알려 줘요
do $$
declare a int; b int; c int;
begin
  select count(*) into a from (select 1 from enrollments where status in ('active', 'pending') group by member_code, course_id having count(*) > 1) x;
  select count(*) into b from (select 1 from enrollments where source = 'order' and order_no is not null group by order_no, course_id having count(*) > 1) x;
  select count(*) into c from (select 1 from courses where product_no is not null and coalesce((opts->>'deleted')::boolean, false) = false group by product_no having count(*) > 1) x;
  if a + b + c > 0 then
    raise exception '겹친 줄을 먼저 정리해 주세요 — 한 회원이 같은 강좌에 수강 중·대기 2줄 이상: %, 같은 주문이 같은 강좌에 2줄 이상: %, 같은 상품에 강좌 2개 이상: %', a, b, c;
  end if;
end $$;
-- 한 회원은 한 강좌에 '수강 중·승인 대기' 줄이 하나뿐(동시에 온 요청·손 등록이 겹쳐도 두 줄이 안 생겨요). enrollments.status 에 extended(재구매로 기간을 늘린 기록)가 더해져요
create unique index if not exists enroll_one_live on enrollments(member_code, course_id) where status in ('active', 'pending');
-- 같은 주문은 한 강좌에 한 번만 등록
create unique index if not exists enroll_order_once on enrollments(order_no, course_id) where source = 'order' and order_no is not null;
-- 상품 1개 = 강좌 1개(지운 강좌 제외)
create unique index if not exists courses_product_one on courses(product_no) where product_no is not null and coalesce((opts->>'deleted')::boolean, false) = false;

-- 정원: 두 주문이 같은 순간에 와도 정원을 넘지 않게, 넣는 순간 강좌 줄을 잠그고 다시 세요. 찼으면 '승인 대기'로 바꿔 넣어요(주문으로 들어온 것만. 관리자 승인·손 등록은 정원을 넘길 수 있어요)
create or replace function lms_capacity() returns trigger language plpgsql set search_path = public as $$
declare cap int;
begin
  if new.status = 'active' and new.source = 'order' then
    select capacity into cap from courses where id = new.course_id for no key update;
    if cap > 0 and (select count(*) from enrollments where course_id = new.course_id and status = 'active' and (ends_at is null or ends_at > now())) >= cap then
      new.status := 'pending';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists enroll_capacity on enrollments;
create trigger enroll_capacity before insert on enrollments for each row execute function lms_capacity();

-- ── 12/27 런런과 같게(화면 맞추기에 필요한 값) ──
-- 마지막으로 강의실에 들어온 때 · 강의마다 그림 · 자료를 받은 횟수
alter table members add column if not exists seen_at timestamptz;
alter table lessons add column if not exists thumb text not null default '';
alter table material_opens add column if not exists times int not null default 1;
-- 과제: 문항별 점수 [10, null, 5](null = 아직 채점 전), 낸 파일의 원래 이름·크기 [{ file, name, size }]
alter table submissions add column if not exists scores jsonb;
alter table submissions add column if not exists files jsonb;
-- 댓글의 답글(parent_id = 원래 댓글). 운영자가 관리 화면에서 쓴 답글은 회원 코드가 없고 by_name·by_role 에 이름과 역할이 남아요
alter table comments add column if not exists parent_id uuid references comments(id);
alter table comments add column if not exists by_name text;
alter table comments add column if not exists by_role text;
alter table comments alter column member_code drop not null;
-- Q&A 답변을 누가 언제 했는지, 답변 사진(3장까지 줄바꿈으로 이음)
alter table comments add column if not exists answer_by text;
alter table comments add column if not exists answer_role text;
alter table comments add column if not exists answer_at timestamptz;
alter table comments add column if not exists answer_image text;
-- 수료증 새 번호(CERT-상품번호-연월-순번)는 겹치지 않게. 이미 나간 SF- 번호는 그대로예요
create unique index if not exists certificates_no_one on certificates(no) where no like 'CERT-%';
-- 파일 버킷: 오피스 문서 50MB, 사진 GIF·HEIC 도 받아요(사진 10MB 제한은 서버가 봐요)
update storage.buckets set file_size_limit = 52428800, allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'] where id = 'lms-tasks';

-- ── 12/27 공지·웨비나·메시지 ──
-- 강좌 공지. cohort 가 비어 있으면 강좌 전체, 있으면 그 기수 수강생에게만. 지우면 deleted_at 만 적혀요
create table if not exists notices (
  id uuid primary key,
  course_id uuid not null references courses(id),
  cohort text,
  title text not null,
  body text not null,
  pinned boolean not null default false,
  author text not null default '',     -- 화면에 보이는 쓴 사람
  author_code text,                    -- 강사·조교가 쓴 것이면 회원 코드(운영자는 비어 있음)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists notices_course on notices(course_id);
alter table notices enable row level security;
grant all on notices to service_role;
-- 무료 웨비나. opts = 서브텍스트·분야·장소·안내 페이지·라이브 입장 링크·채팅방(링크·비밀번호)·유튜브·완주 코드
create table if not exists webinars (
  id uuid primary key,
  title text not null,
  instructor text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  entry_minutes int not null default 15, -- 시작 몇 분 전부터 입장
  capacity int,                          -- 비어 있으면 제한 없음
  open boolean not null default true,    -- 신청 받기
  thumb text not null default '',
  onepaper text not null default '',
  opts jsonb,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table webinars enable row level security;
grant all on webinars to service_role;
-- 웨비나 신청자(비회원 포함). 개인정보를 파기하거나 웨비나를 지우면 이름·번호·동의가 비워지고 빈 줄만 남아요
create table if not exists webinar_applicants (
  id uuid primary key,
  webinar_id uuid not null references webinars(id),
  name text,
  phone text,                          -- 숫자만
  agree jsonb,                         -- { age14, privacy, marketing, ad }
  consent_version text,                -- 동의한 동의문 판(settings 의 webinar_consent)
  attended boolean,                    -- 비어 있음 = 아직 정하지 않음
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  applied_at timestamptz not null default now() -- 마지막으로 신청을 누른 때
);
-- 같은 번호는 한 웨비나에 한 줄만(동시에 눌러도). 비운 줄(null)은 여러 개여도 돼요
create unique index if not exists webinar_applicants_one on webinar_applicants(webinar_id, phone);
alter table webinar_applicants enable row level security;
grant all on webinar_applicants to service_role;
-- 메시지 설정과 신청 동의문은 settings 표의 'messaging' · 'webinar_consent' 줄에 있어요(새 표 없음)

-- 기수를 옮기기 전에 듣던 기수 { cohort, status, starts_at, ends_at, source }. 옮긴 기수에서 제외하면 이 상태로 돌아가요
alter table enrollments add column if not exists prev jsonb;

-- 고객 관리(CRM): 운영자가 적은 메모만 담아요. 이름·연락처·동의·주문은 아임웹에서 그때그때 읽고 여기 두지 않아요. 저장한 묶음은 settings 표의 'crm_groups' 줄
create table if not exists crm_notes (
  code text primary key,               -- 아임웹 회원 코드
  memo text not null default '',
  updated_at timestamptz not null default now()
);
alter table crm_notes enable row level security;
grant all on crm_notes to service_role;

-- ── 확인(읽기만 해요). 아래 칸이 모두 true 면 새 서버 코드를 올려도 돼요 ──
-- 예약 작업(5분 점검)은 따로 확인: cron.job 의 net.http_post 에 timeout_milliseconds := 60000 을 넣어야 주문이 많을 때 중간에 끊기지 않아요
select
  (select count(*) = 20 from information_schema.columns where table_schema = 'public' and (table_name, column_name) in (('enrollments', 'locked'), ('enrollments', 'closed'), ('enrollments', 'reason'), ('enrollments', 'prev'), ('comments', 'deleted_at'), ('comments', 'image_path'), ('comments', 'edited_at'), ('lessons', 'deleted_at'),
    ('members', 'seen_at'), ('lessons', 'thumb'), ('material_opens', 'times'), ('submissions', 'scores'), ('submissions', 'files'), ('comments', 'parent_id'), ('comments', 'by_name'), ('comments', 'by_role'), ('comments', 'answer_by'), ('comments', 'answer_role'), ('comments', 'answer_at'), ('comments', 'answer_image'))) as columns_ready,
  (select is_nullable = 'YES' from information_schema.columns where table_schema = 'public' and table_name = 'comments' and column_name = 'member_code') as replies_ready,
  (select file_size_limit = 52428800 from storage.buckets where id = 'lms-tasks') as files_ready,
  to_regclass('public.certificates') is not null as certificates_ready,
  (select count(*) = 4 from pg_class where relnamespace = 'public'::regnamespace and relname in ('notices', 'webinars', 'webinar_applicants', 'crm_notes') and relrowsecurity) as webinars_ready,
  (select count(*) = 4 from pg_indexes where schemaname = 'public' and indexname in ('enroll_one_live', 'enroll_order_once', 'courses_product_one', 'certificates_no_one')) as indexes_ready,
  exists (select 1 from pg_trigger where tgname = 'enroll_capacity' and not tgisinternal) as capacity_ready;
