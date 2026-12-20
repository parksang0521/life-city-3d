// =====================================================================
//  라이프 시티 3D — 게임 데이터 & 밸런스 설정
//  수치만 바꿔도 게임 전체 밸런스를 조정할 수 있도록 여기에 모아둠
// =====================================================================

const CONFIG = {
  // ---- 도시 (단위: m) ----
  GRID: 5,             // 5 x 5 블록
  BLOCK: 60,           // 블록 한 변
  ROAD: 14,            // 도로 폭 (왕복 2차선)

  // ---- 시간 ----
  // 현실 1시간 = 게임 하루(24시간)  →  현실 1초 = 게임 0.4분, 게임 1시간 = 현실 2분 30초
  MIN_PER_SEC: 24 * 60 / 3600,
  SLEEP_MIN_PER_SEC: 150,   // 수면 빨리감기: 8시간 ≈ 3초
  START_TIME: 7 * 60,       // 1일차 07:00 시작
  MONTH_DAYS: 7,            // 게임 내 한 달 = 7일 (월급 주기)
  MONTHS_PER_YEAR: 4,       // 게임 내 1년 = 4개월 = 28일 (연차 1년 증가 주기)
  // → 월급 = 연봉 ÷ 4

  // ---- 시작 ----
  START_MONEY: 3000000,

  // ---- 플레이어 ----
  EYE: 1.7, WALK: 4.2, RUN: 7.2, RADIUS: 0.35,

  // ---- 욕구 (시간당) ----
  HUNGER_PER_HOUR: 6,       // 포만감 감소 → 약 16시간이면 0
  REST_PER_HOUR: 5,         // 수면 게이지 감소 → 약 20시간이면 0 (근무 강도 배율 적용)
  SLEEP_REST_PER_HOUR: 12.5,// 잠잘 때 회복 (집 품질 배율 적용)
  STARVE_DAMAGE: 7,         // 포만감 0일 때 건강 감소/시간
  EXHAUST_DAMAGE: 9,        // 수면 0일 때 건강 감소/시간
  REGEN: 2,                 // 둘 다 25 이상이면 건강 회복/시간
  CAFFEINE_MAX: 3,          // 하루 카페인 효과 한도

  // ---- 직장 ----
  ABSENCE_LIMIT: 3,         // 무단결근 누적 시 해고
  LATE_GRACE: 10,           // 근무 시작 후 10분까지 정시
  ABSENT_AFTER: 60,         // 근무 시작 60분 후까지 미출근 = 결근

  // ---- 경제 ----
  TAX: [[30e6, 0.08], [60e6, 0.12], [100e6, 0.18], [Infinity, 0.25]],  // 연봉 구간별 세금+4대보험
  CAR_UPKEEP: 300000,       // 차 1대당 월 유지비 (보험·세금·연료)
  CAR_SELL_RATE: 0.6,
  HOUSE_SELL_RATE: 0.9,
  FIRE_SALE_RATE: 0.7,      // 빚 때문에 강제 처분될 때

  // ---- 교통 ----
  NPC_CARS: 18,
  PEDESTRIANS: 34,
};

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];
const mod = (a, n) => ((a % n) + n) % n;

// ---------------------------------------------------------------------
//  직업
//  shifts(day, job) → 그날 시작하는 근무 [시작시, 종료시] 목록 (종료가 24 넘으면 다음날까지)
//  intensity: 근무 중 피로/허기 소모 배율
// ---------------------------------------------------------------------
const JOBS = {
  barista: {
    name: '바리스타', icon: '☕', place: 'cafe',
    salary: 26e6, raise: 0.03, intensity: 1.0,
    risk: '낮음', riskStars: 1, workStars: 2,
    riskText: '위험 거의 없음. 대신 연봉이 낮고 인상 폭도 작아요.',
    schedule: '주 5일 (월–금) 07:00–16:00',
    titles: ['바리스타', '바리스타', '시니어 바리스타', '매니저', '점장'],
    desc: '손님 주문을 받아 음료를 만들어 전달. 실수하면 성과가 깎여요.',
    shifts: (day) => (mod(day - 1, 7) < 5 ? [[7, 16]] : []),
  },
  doctor: {
    name: '의사', icon: '🩺', place: 'hospital',
    salary: 120e6, raise: 0.07, intensity: 1.6,
    risk: '의료소송', riskStars: 3, workStars: 5,
    riskText: '연봉 최고. 하지만 오진·지연 치료가 쌓이면 의료소송으로 재산의 30~70%를 한순간에 잃을 수 있어요. 실수가 없어도 소송은 가끔 생겨요.',
    schedule: '월–금 08–20, 토 08–14 + 3일마다 당직(20–다음날 08) + 비번 중 응급콜',
    titles: ['전공의', '전공의', '전문의', '임상조교수', '과장'],
    desc: '응급실 환자의 증상을 보고 진단·치료를 결정. 당직 중엔 당직실에서 쪽잠, 응급콜이 오면 1시간 안에 병원 도착.',
    shifts: (day) => {
      const wd = mod(day - 1, 7), s = [];
      if (wd < 5) s.push([8, 20]); else if (wd === 5) s.push([8, 14]);
      if (day % 3 === 0) s.push([20, 32]);
      return s;
    },
  },
  police: {
    name: '경찰관', icon: '👮', place: 'police',
    salary: 42e6, raise: 0.05, intensity: 1.3,
    risk: '부상', riskStars: 2, workStars: 3,
    riskText: '위험한 현장에서 다칠 수 있어요. 판단을 잘못하면 위험도가 크게 올라가고 드물게 순직할 수도 있어요. 공무 중 부상은 공상 처리(치료비 무료).',
    schedule: '4조 2교대: 주간(08–20) → 야간(20–08) → 비번 → 휴무',
    titles: ['순경', '경장', '경사', '경위', '경감'],
    desc: '무전 신고가 들어오면 순찰차로 출동해 현장을 처리. 빨리 도착할수록 평가가 좋아요.',
    shifts: (day, job) => {
      const i = mod(day - job.hireDay - 1, 4);
      return i === 0 ? [[8, 20]] : i === 1 ? [[20, 32]] : [];
    },
  },
  firefighter: {
    name: '소방관', icon: '🚒', place: 'firestation',
    salary: 45e6, raise: 0.05, intensity: 1.4,
    risk: '순직', riskStars: 4, workStars: 4,
    riskText: '화재 현장에 가까이 있을수록, 불이 클수록, 피곤할수록 부상·순직 확률이 올라가요. 순직하면 인생이 끝납니다.',
    schedule: '3조 1교대: 당번 24시간(09–다음날 09) → 비번 → 휴무',
    titles: ['소방사', '소방교', '소방장', '소방위', '소방경'],
    desc: '화재 출동 시 소방차를 몰고 현장에 가서 마우스 왼쪽 버튼으로 방수(물 뿌리기). 출동 대기 중엔 대기실에서 쉴 수 있어요.',
    shifts: (day, job) => (mod(day - job.hireDay - 1, 3) === 0 ? [[9, 33]] : []),
  },
};

// ---------------------------------------------------------------------
//  도시 배치 (행 = 북→남, 열 = 서→동). park / generic = 장식 블록
// ---------------------------------------------------------------------
const LAYOUT = [
  ['gosiwon',    'mart',      'cafe',        'generic',    'studio'],
  ['park',       'police',    'generic',     'restaurant', 'apartment'],
  ['hospital',   'generic',   'park',        'cardealer',  'generic'],
  ['generic',    'insurance', 'firestation', 'generic',    'house'],
  ['realestate', 'generic',   'park',        'mart2',      'penthouse'],
];

// kind: home | work | mart | restaurant | cardealer | realestate | insurance
const PLACES = {
  gosiwon:     { name: '행복 고시원',      kind: 'home', icon: '🛏️', color: '#9c8a76', w: 18, d: 16, h: 13,
                 rent: 1200000, price: 0, quality: 0.8, upkeep: 0, room: [5, 6] },
  studio:      { name: '원룸 오피스텔',    kind: 'home', icon: '🏠', color: '#b7a58a', w: 18, d: 16, h: 22,
                 rent: 2000000, price: 80e6, quality: 1.0, upkeep: 100000, room: [8, 8] },
  apartment:   { name: '시티 아파트',      kind: 'home', icon: '🏬', color: '#8c9aa8', w: 22, d: 18, h: 45,
                 rent: 5000000, price: 300e6, quality: 1.15, upkeep: 300000, room: [12, 10] },
  house:       { name: '정원 딸린 단독주택', kind: 'home', icon: '🏡', color: '#c9b49a', w: 20, d: 16, h: 7, style: 'house',
                 rent: 9000000, price: 700e6, quality: 1.25, upkeep: 600000, room: [14, 12] },
  penthouse:   { name: '스카이 펜트하우스', kind: 'home', icon: '🌇', color: '#4a5a70', w: 24, d: 20, h: 70, style: 'glass',
                 rent: 30e6, price: 2000e6, quality: 1.4, upkeep: 2000000, room: [18, 14] },

  cafe:        { name: '카페 모닝빈',      kind: 'work', icon: '☕', color: '#8a5d43', w: 22, d: 16, h: 8, job: 'barista' },
  hospital:    { name: '시티 종합병원',    kind: 'work', icon: '🏥', color: '#dfe4ea', w: 40, d: 30, h: 34, job: 'doctor' },
  police:      { name: '시티 경찰서',      kind: 'work', icon: '👮', color: '#4a5f86', w: 26, d: 20, h: 14, job: 'police', vehicle: 'police' },
  firestation: { name: '시티 소방서',      kind: 'work', icon: '🚒', color: '#a8433a', w: 30, d: 20, h: 12, job: 'firefighter', vehicle: 'firetruck' },

  mart:        { name: '편의점 (북쪽)',    kind: 'mart', icon: '🏪', color: '#2f8a5e', w: 16, d: 12, h: 5 },
  mart2:       { name: '편의점 (남쪽)',    kind: 'mart', icon: '🏪', color: '#2f8a5e', w: 16, d: 12, h: 5 },
  restaurant:  { name: '한끼 식당',        kind: 'restaurant', icon: '🍲', color: '#b0603e', w: 18, d: 14, h: 6 },
  cardealer:   { name: '드림 모터스',      kind: 'cardealer', icon: '🚗', color: '#9a4242', w: 30, d: 18, h: 8 },
  realestate:  { name: '행복 부동산',      kind: 'realestate', icon: '🔑', color: '#a8774f', w: 16, d: 12, h: 6 },
  insurance:   { name: '든든 보험',        kind: 'insurance', icon: '🛡️', color: '#3c6e8f', w: 18, d: 14, h: 16 },
};

// ---------------------------------------------------------------------
//  차량 (속도 m/s: 28 ≈ 100km/h)
// ---------------------------------------------------------------------
const CARS = {
  compact:   { name: '중고 경차',   price: 5e6,   max: 28, accel: 5.0, turn: 1.9, color: '#e3c445', len: 3.6, wid: 1.6, h: 1.45 },
  sedan:     { name: '준중형 세단', price: 25e6,  max: 38, accel: 7.0, turn: 1.8, color: '#3d6fd1', len: 4.5, wid: 1.8, h: 1.4 },
  suv:       { name: 'SUV',         price: 48e6,  max: 36, accel: 6.5, turn: 1.6, color: '#2b2f38', len: 4.8, wid: 1.95, h: 1.75 },
  sports:    { name: '스포츠카',    price: 180e6, max: 58, accel: 11,  turn: 2.1, color: '#d63a3a', len: 4.4, wid: 1.9, h: 1.2 },
  police:    { name: '순찰차',      price: 0, max: 42, accel: 8.0, turn: 1.9, color: '#f2f2f2', len: 4.7, wid: 1.85, h: 1.45, kind: 'police', hidden: true },
  firetruck: { name: '소방차',      price: 0, max: 30, accel: 4.5, turn: 1.3, color: '#c81e1e', len: 8.0, wid: 2.5, h: 3.0, kind: 'fire', hidden: true, eye: 2.4 },
};

// ---------------------------------------------------------------------
//  음식
// ---------------------------------------------------------------------
const MART_ITEMS = [
  { id: 'gimbap',    name: '삼각김밥',     icon: '🍙', price: 1500,  hunger: 12 },
  { id: 'ramen',     name: '컵라면',       icon: '🍜', price: 1800,  hunger: 18 },
  { id: 'sandwich',  name: '샌드위치',     icon: '🥪', price: 4000,  hunger: 25 },
  { id: 'lunchbox',  name: '도시락',       icon: '🍱', price: 5500,  hunger: 40 },
  { id: 'coffee',    name: '캔커피',       icon: '☕', price: 1500,  rest: 8,  caffeine: true },
  { id: 'energy',    name: '에너지 드링크', icon: '🥤', price: 2500,  rest: 14, caffeine: true },
  { id: 'groceries', name: '장보기 식재료', icon: '🥬', price: 15000, cook: 65, desc: '집 냉장고에서 요리 (포만감 +65)' },
];
const RESTAURANT_MENU = [
  { name: '김치찌개 백반', icon: '🍲', price: 9000,   hunger: 50, minutes: 30 },
  { name: '제육볶음 정식', icon: '🍛', price: 11000,  hunger: 60, minutes: 30 },
  { name: '삼겹살 2인분',  icon: '🥓', price: 32000,  hunger: 80, minutes: 60, health: 3 },
  { name: '한우 오마카세', icon: '🥩', price: 150000, hunger: 95, minutes: 90, health: 10 },
];

// ---------------------------------------------------------------------
//  보험 (월 보험료는 월급날 자동 납부)
// ---------------------------------------------------------------------
const INSURANCE = {
  malpractice: { name: '의료배상책임보험', icon: '⚖️', monthly: 3000000, cover: 0.7, desc: '의료소송 배상금의 70%를 보험사가 대신 냅니다.' },
  accident:    { name: '상해보험',         icon: '🩹', monthly: 300000,  cover: 0.8, desc: '부상·치료로 인한 병원비의 80%를 보장합니다.' },
};

// ---------------------------------------------------------------------
//  바리스타 메뉴
// ---------------------------------------------------------------------
const DRINKS = ['아메리카노', '카페라떼', '바닐라라떼', '카푸치노', '아이스티', '핫초코'];

// ---------------------------------------------------------------------
//  응급실 환자 (answer: 정답 index, sev: 1 경증 ~ 3 위급)
// ---------------------------------------------------------------------
const PATIENT_CASES = [
  { dx: '급성 충수염', sev: 2, symptoms: '오른쪽 아랫배 통증, 미열, 구토', vitals: '체온 38.1℃ · 맥박 102 · 맥버니 압통(+)',
    options: ['복부 CT 후 충수절제술', '진통제 처방 후 귀가', '위내시경 예약', '물리치료'] },
  { dx: '급성 심근경색', sev: 3, symptoms: '가슴을 쥐어짜는 통증 30분 지속, 왼팔 저림, 식은땀', vitals: '혈압 150/95 · 맥박 115 · 심전도 ST분절 상승',
    options: ['즉시 심혈관 조영술(PCI)', '소화제 처방', '근육이완제 주사', '안정 후 귀가'] },
  { dx: '급성 뇌졸중', sev: 3, symptoms: '한쪽 팔다리 마비, 어눌한 말투, 얼굴 비대칭 (발병 1시간)', vitals: '혈압 180/100 · 의식 명료',
    options: ['뇌 CT 후 혈전용해술', '두통약 처방', '수면 유도 후 관찰', '안과 진료 의뢰'] },
  { dx: '요골 원위부 골절', sev: 1, symptoms: '넘어지면서 손을 짚은 뒤 손목 부종과 변형, 극심한 통증', vitals: 'X-ray: 요골 원위부 골절',
    options: ['도수 정복 후 깁스 고정', '파스 붙이고 귀가', '항생제 투여', '수액만 투여'] },
  { dx: '폐렴', sev: 2, symptoms: '3일째 고열, 기침, 누런 가래, 숨이 참', vitals: 'SpO2 91% · 체온 39.0℃ · 흉부 수포음',
    options: ['흉부 X-ray 후 항생제 치료·입원', '기침약만 처방', '위장약 처방', '해열제만 주고 귀가'] },
  { dx: '급성 위장염(탈수)', sev: 1, symptoms: '반복되는 구토와 설사, 복통, 입이 마름', vitals: '혈압 100/65 · 맥박 105 · 피부 탄력 저하',
    options: ['수액 및 전해질 보충', '응급 개복 수술', '깁스 고정', '항우울제 처방'] },
  { dx: '아나필락시스', sev: 3, symptoms: '땅콩 섭취 후 전신 두드러기, 입술 부종, 호흡곤란', vitals: '혈압 80/50 · 쌕쌕거림',
    options: ['에피네프린 즉시 근주 + 산소', '해열제 투여', '관찰 후 귀가', '소화제 처방'] },
  { dx: '저혈당 쇼크', sev: 3, symptoms: '당뇨 환자, 식은땀, 떨림, 의식 저하', vitals: '혈당 42mg/dL',
    options: ['포도당 정맥 주사', '인슐린 추가 투여', '수면제 투여', '진통제 투여'] },
  { dx: '편두통', sev: 1, symptoms: '한쪽 머리의 박동성 두통, 빛과 소리에 예민, 구역감', vitals: '신경학적 검사 정상 · 활력징후 정상',
    options: ['진통제·진토제 투여 후 경과 관찰', '응급 개두술', '항생제 정맥 주사', '깁스 고정'] },
  { dx: '손바닥 열상', sev: 1, symptoms: '깨진 유리에 손바닥이 베여 출혈', vitals: '깊이 1.5cm 열상 · 힘줄 손상 없음',
    options: ['세척 후 봉합 + 파상풍 주사', '반창고만 붙이고 귀가', '깁스 고정', '수혈'] },
  { dx: '기흉', sev: 2, symptoms: '마른 체형 20대, 갑작스런 한쪽 가슴 통증과 호흡곤란', vitals: 'SpO2 92% · 한쪽 호흡음 감소',
    options: ['흉관 삽입술', '소화제 처방', '진통제 후 귀가', '물리치료'] },
  { dx: '요로결석', sev: 1, symptoms: '옆구리를 칼로 찌르는 듯한 통증, 혈뇨', vitals: '활력징후 안정 · CT 요관 결석 5mm',
    options: ['진통제·수액 후 배출 유도', '응급 개복 수술', '항우울제 처방', '깁스 고정'] },
];

// ---------------------------------------------------------------------
//  경찰 신고 (danger: 0 안전 ~ 3 위험, answer = options[0])
// ---------------------------------------------------------------------
const POLICE_CALLS = [
  { type: '교통사고', danger: 1, props: 'crash', desc: '교차로에서 차량 두 대 접촉사고. 운전자들이 언성을 높이고 있습니다.',
    options: ['경광등으로 후방 통제 후 부상자 확인·사고 경위 조사', '알아서 합의하라고 하고 복귀', '한쪽 운전자 편을 들어준다'] },
  { type: '주취자 소란', danger: 2, desc: '술에 취한 시민이 편의점 앞에서 소리를 지르며 행인을 위협합니다.',
    options: ['거리를 두고 차분히 대화해 진정시킨 뒤 보호자 연락', '무시하고 순찰 계속', '큰소리로 맞대응한다'] },
  { type: '실종 아동', danger: 0, desc: '공원에서 6살 아이를 잃어버렸다는 보호자의 신고입니다.',
    options: ['인상착의 확인 후 무전 공유 및 주변 수색', '보호자에게 집에서 기다리라고 한다', '다음 날 다시 오라고 한다'] },
  { type: '가정 내 다툼', danger: 3, desc: '집 안에서 고성과 물건 깨지는 소리가 난다는 이웃 신고입니다.',
    options: ['지원 요청 후 2인 1조로 진입, 당사자 분리', '문 앞에서 조용해질 때까지 기다린다', '혼자 문을 부수고 진입한다'] },
  { type: '도로 위 낙하물', danger: 2, desc: '화물차에서 떨어진 짐이 도로를 막고 있습니다.',
    options: ['순찰차로 후방 차단 후 낙하물 제거', '차량 사이로 뛰어들어 맨손으로 치운다', '보고만 하고 복귀'] },
  { type: '분실물 신고', danger: 0, desc: '지갑을 잃어버렸다는 시민이 도움을 요청합니다.',
    options: ['분실 경위 청취 후 습득물 조회·접수', '경찰 업무가 아니라고 돌려보낸다', '대충 메모만 하고 떠난다'] },
  { type: '수상한 사람 신고', danger: 2, desc: '골목에서 남의 차 안을 들여다보는 사람이 있다는 신고입니다.',
    options: ['신분 확인 후 정황 질문, 필요시 지원 요청', '보자마자 제압한다', '못 본 척 지나간다'] },
  { type: '층간소음 민원', danger: 1, desc: '밤늦게 위층 소음 때문에 다툼이 생겼습니다.',
    options: ['양측 입장을 듣고 중재, 관리사무소 연계', '한쪽에게만 경고한다', '그냥 참으라고 한다'] },
];
