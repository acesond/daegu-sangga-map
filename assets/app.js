/* ══════════════════════════════════════════════════════════════════
   대구 상가시세 지도 (카카오맵 JS SDK)
   상권 핀(건수는 data/items.js 기준) · 구·시 바로가기 · 검색 · 유형 필터 · 위성 전환 ·
   도보/자동차/기차/비행기 이동 연출 · 상세 카드(PDF·MD·길찾기)
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var CFG = Object.assign({
    KAKAO_JS_KEY: '', HOME: { lat: 35.855, lon: 128.61, level: 8 },
    WALK_KM: 1.5, ARRIVE_LEVEL: 4
  }, window.APP_CONFIG || {});

  // ── 지역(탭) 정의 — 대구(기존 853곳) / 부산(outputs/busan → data/busan_items.js) ──
  var REGION_DEFS = {
    daegu: {
      key: 'daegu', name: '대구', kicker: '대구광역시 · 역별 상가시세조사',
      allLabel: '대구 전체', home: CFG.HOME,
      data: window.SURVEY || { meta: {}, items: [] },
      qPlaceholder: '상권 · 역 · 동 · 단지 이름으로 찾기', homeTitle: '대구 전체'
    },
    busan: {
      key: 'busan', name: '부산', kicker: '부산광역시 · 역별 상가시세조사',
      allLabel: '부산 전체',
      data: window.SURVEY_BUSAN || { meta: {}, items: [] },
      qPlaceholder: '상권 · 역 · 구 · 단지 이름으로 찾기', homeTitle: '부산 전체'
    }
  };
  var DATA = null, ITEMS = [], META = {}, IDX = {}, ALIAS = {}, ALIAS_REV = {};

  // 이름표 정리 — 원본 목록 번호(㉞ · '51 ')와 보고서 메타('(표준 17쪽 보고서 · v1.7.0)')는 화면에서 뺀다.
  // 코드(D34 등)는 카드 배지로 따로 보이므로 번호가 없어도 구분된다.
  function cleanLabel(s) {
    return String(s == null ? '' : s)
      .replace(/^[\u2460-\u24FF\u2776-\u2793\u3251-\u325F\u32B1-\u32BF]\s*/, '')
      .replace(/^\d{1,3}\s+(?=[^\d\s])/, '')
      .replace(/\s*\((?:표준[^()]*보고서[^()]*|v\d+(?:\.\d+)+[^()]*)\)\s*$/, '')
      .trim();
  }

  // 지역 데이터를 현재 컨텍스트(ITEMS/META/IDX)로 올린다. 탭 전환 때마다 불린다.
  function applyRegionData(region) {
    var def = REGION_DEFS[region] || REGION_DEFS.daegu;
    DATA = def.data || { meta: {}, items: [] };
    ITEMS = DATA.items || [];
    META = DATA.meta || {};
    // 확인된 값 정정(data/value_fixes.js) — 대구 items.js 를 다시 빌드해 같은 오류(old)가 되살아났을 때만 덮어쓴다.
    (window.VALUE_FIXES || []).forEach(function (fx) {
      ITEMS.forEach(function (it) {
        if (it.k === fx.k && String(it[fx.f] == null ? '' : it[fx.f]) === String(fx.old)) it[fx.f] = fx['new'];
      });
    });
    ITEMS.forEach(function (it) { it.lab = cleanLabel(it.lab); it.pl = cleanLabel(it.pl) || it.pl; });
    // 환승역처럼 같은 이름(k)이 두 번 이상 나오면 노선을 붙인 고유 키(uk)를 만든다.
    var KCOUNT = {};
    ITEMS.forEach(function (it) { KCOUNT[it.k] = (KCOUNT[it.k] || 0) + 1; });
    ITEMS.forEach(function (it) {
      it.dup = KCOUNT[it.k] > 1;
      it.uk = it.dup && it.ln ? it.k + ' ' + it.ln : it.k;
    });
    IDX = {};
    ITEMS.forEach(function (it) {
      IDX[it.uk] = it;
      IDX[it.k] = IDX[it.k] || it;
      IDX[it.nm] = IDX[it.nm] || it;
    });
    // 옛 이름·통칭 별칭 → 현재 항목 (대구광역시 고시 제2024-220호: 2호선 대공원역 → 수성알파시티역)
    ALIAS = region === 'daegu' ? { '대공원역': '수성알파시티역' } : {};
    ALIAS_REV = {};
    Object.keys(ALIAS).forEach(function (a) {
      var it = IDX[ALIAS[a]];
      if (!it) return;
      IDX[a] = it;
      (ALIAS_REV[it.k] = ALIAS_REV[it.k] || []).push(a);
    });
  }
  function lineTag(it) { return it.dup && it.ln ? ' (' + it.ln + ')' : ''; }
  function nameHay(it) {
    return [it.k, it.nm, it.lab, it.pl, it.dg, it.sg, it.ln].concat(ALIAS_REV[it.k] || []);
  }

  var COLORS = { '역세권': '#1E64D6', '일반': '#DE7C00', '단지내': '#17864B' };
  var TYPE_ORDER = ['역세권', '일반', '단지내'];
  var BUSAN_TYPES = ['역세권', '단지내'];       // 부산 탭 유형(역 주변 상권 / 단지내상가)
  var MODE = {
    walk:  { e: '🚶', n: '도보',   c: '#14625A', dur: [950, 1350] },
    car:   { e: '🚗', n: '자동차', c: '#9A731D', dur: [1150, 1550] },
    train: { e: '🚆', n: '기차',   c: '#953A2E', dur: [1450, 1950] },
    plane: { e: '✈️', n: '비행기', c: '#1E64D6', dur: [1550, 2050] }
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var params = new URLSearchParams(location.search);

  var S = {
    region: 'daegu', key: '', map: null, mock: false, ready: false,
    district: 'all', dong: 'all', type: 'all', q: '', sel: null, pos: null, sat: false,
    overlays: [], trav: null, busy: false, hintShown: false, folded: false
  };

  /* ─────────── 지역(탭) 도우미 ───────────
     대구: district=구·시, dong=동.  부산: district=노선 키(l1…), dong=구·군. */
  function isBusan() { return S.region === 'busan'; }
  function regionDef() { return REGION_DEFS[S.region] || REGION_DEFS.daegu; }
  function typeOrder() { return isBusan() ? BUSAN_TYPES : TYPE_ORDER; }
  function lineInfo(key) {
    var ls = META.lines || [];
    for (var i = 0; i < ls.length; i++) if (ls[i].key === key) return ls[i];
    return null;
  }
  function lineColor(key) { var l = lineInfo(key); return l ? l.color : '#1E64D6'; }
  function itemColor(it) { return isBusan() ? lineColor(it.lnk) : COLORS[it.t]; }
  function inDistrict(i) { return S.district === 'all' || (isBusan() ? i.lnk === S.district : i.sg === S.district); }
  function inSub(i) { return S.dong === 'all' || (isBusan() ? i.sg === S.dong : matchesDong(i)); }

  /* ─────────── 유틸 ─────────── */
  /* ─────────── 핀 겹침 방지(미세 오프셋) ───────────
     같은 좌표·45m 안에 붙은 핀은 작은 원 위에 20~40m씩 흩어 놓는다.
     데이터에 dlat/dlon이 있으면 그대로 쓰고, 없으면(옛 데이터·재빌드) 여기서 한 번 계산한다.
     lat/lon(실좌표)은 그대로 두고 그리는 위치만 옮긴다 — 길찾기·거리 계산은 실좌표. */
  var SPREAD_M = 45;
  function ensureSpreads() {
    if (!ITEMS.length || ITEMS.spreadDone) return;
    for (var q = 0; q < ITEMS.length; q++) { if (ITEMS[q].dlat !== undefined) { ITEMS.spreadDone = true; return; } }
    var n = ITEMS.length, parent = new Array(n);
    for (var i = 0; i < n; i++) parent[i] = i;
    function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    for (var a = 0; a < n; a++) {
      for (var b = a + 1; b < n; b++) {
        var A = ITEMS[a], B = ITEMS[b];
        if (Math.abs(A.lat - B.lat) > 0.0012 || Math.abs(A.lon - B.lon) > 0.0015) continue;
        if (hav(A, B) * 1000 < SPREAD_M) { var ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
      }
    }
    var groups = {};
    for (var j = 0; j < n; j++) { var r = find(j); (groups[r] = groups[r] || []).push(j); }
    Object.keys(groups).forEach(function (r) {
      var arr = groups[r]; if (arr.length < 2) return;
      var R = arr.length <= 4 ? 22 : (arr.length <= 8 ? 30 : 38);
      arr.forEach(function (idx, k) {
        var ang = -Math.PI / 2 + 2 * Math.PI * k / arr.length;
        var it = ITEMS[idx];
        it.dlat = (R * Math.sin(ang)) / 110540;
        it.dlon = (R * Math.cos(ang)) / (111320 * Math.cos(it.lat * Math.PI / 180));
      });
    });
    ITEMS.spreadDone = true;
  }
  function plat(it) { return it.lat + (it.dlat || 0); }
  function plon(it) { return it.lon + (it.dlon || 0); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function hav(a, b) {
    var R = 6371, rad = Math.PI / 180;
    var dLa = ((b.lat || 0) - (a.lat || 0)) * rad, dLo = ((b.lon || 0) - (a.lon || 0)) * rad;
    var h = Math.pow(Math.sin(dLa / 2), 2) +
            Math.cos((a.lat || 0) * rad) * Math.cos((b.lat || 0) * rad) * Math.pow(Math.sin(dLo / 2), 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function fmtKm(km) { return km < 1 ? Math.round(km * 1000) + ' m' : (km < 10 ? km.toFixed(1) : Math.round(km)) + ' km'; }

  // 광역권/도시 구분 — 같은 도시면 거리로 도보/자동차, 다른 도시면 기차, 다른 광역권이면 비행기
  var CITY = { '중구': '대구', '동구': '대구', '서구': '대구', '남구': '대구', '북구': '대구',
               '수성구': '대구', '달서구': '대구', '달성군': '대구', '군위군': '대구', '경산시': '경산' };
  function regionOf(sg, region) {
    if ((region || S.region) === 'busan') return { city: '부산', metro: '부산경남' };   // 부산 탭은 모두 같은 도시
    var city = CITY[sg] || sg || '대구';
    var metro = (city === '대구' || city === '경산') ? '대구경북' : '그밖';
    return { city: city, metro: metro };
  }
  function modeFor(a, b) {
    var A = regionOf(a.sg), B = regionOf(b.sg);
    if (A.metro !== B.metro) return 'plane';
    if (A.city !== B.city) return 'train';
    return hav(a, b) < CFG.WALK_KM ? 'walk' : 'car';
  }

  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('on'); }, ms || 2400);
  }

  /* ─────────── 동(dg) 정규화 ───────────
     '성내동 · 북성로', '신천1·2동' 같은 복합·묶음 표기를 칩 하나씩 쓸 수 있는 동 이름들로 나눈다. */
  var DONG_NONE = '__none__';
  function dongTokens(raw) {
    var out = [];
    String(raw == null ? '' : raw).split(/[,·\/]/).forEach(function (part) {
      part = String(part).replace(/\s+/g, ' ').trim();
      if (!part) return;
      var m = /^([가-힣A-Za-z]+?)((?:\d+[·,]?)+)(동|가)$/.exec(part.replace(/\s+/g, ''));
      if (m) {                                   // 신천1·2동 → 신천1동, 신천2동
        (m[2].match(/\d+/g) || []).forEach(function (n) { out.push(m[1] + n + m[3]); });
        return;
      }
      out.push(part);
    });
    return out;
  }
  function dongLabel(name) { return name === DONG_NONE ? '동 미지정' : name; }

  // 구·유형·검색어를 기준으로 동별 건수 (칩에 쓰는 숫자)
  function dongStats() {
    var scope = ITEMS.filter(function (i) {
      return (S.district === 'all' || i.sg === S.district) &&
             (S.type === 'all' || i.t === S.type) && matchesQuery(i);
    });
    var cnt = {}, order = [];
    scope.forEach(function (i) {
      var toks = dongTokens(i.dg);
      if (!toks.length) toks = [DONG_NONE];
      toks.forEach(function (t) {
        if (!(t in cnt)) { cnt[t] = 0; order.push(t); }
        cnt[t] += 1;
      });
    });
    return {
      total: scope.length,
      list: order.map(function (t) { return { name: t, n: cnt[t] }; })
        .sort(function (a, b) {
          if (a.name === DONG_NONE) return 1;
          if (b.name === DONG_NONE) return -1;
          return b.n - a.n || a.name.localeCompare(b.name, 'ko');
        })
    };
  }

  // 부산: 노선을 고르면 그 노선의 구·군 칩이 둘째 줄에 붙는다
  function renderGuChipsBusan() {
    var nav = $('#dongChips');
    if (S.district === 'all') { nav.hidden = true; nav.innerHTML = ''; return; }
    var scope = ITEMS.filter(function (i) { return i.lnk === S.district; });
    var cnt = {};
    scope.forEach(function (i) { if (i.sg) cnt[i.sg] = (cnt[i.sg] || 0) + 1; });
    var order = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || a.localeCompare(b, 'ko'); });
    nav.hidden = false;
    if (!scope.length) { nav.innerHTML = '<span class="dnote">이 노선은 아직 조사 전입니다</span>'; return; }
    var html = '<button class="chip dong' + (S.dong === 'all' ? ' on' : '') + '" data-g="all">전체 <b>' + scope.length + '</b></button>';
    html += order.map(function (g) {
      return '<button class="chip dong' + (S.dong === g ? ' on' : '') + '" data-g="' + esc(g) +
        '" title="' + esc(g) + ' · ' + cnt[g] + '곳">' + esc(g) + ' <b>' + cnt[g] + '</b></button>';
    }).join('');
    nav.innerHTML = html;
  }

  function renderDongChips() {
    var nav = $('#dongChips');
    if (!nav) return;
    if (isBusan()) { renderGuChipsBusan(); return; }
    if (S.district === 'all') {                   // 대구 전체에서는 동 줄을 숨긴다
      nav.hidden = true;
      nav.innerHTML = '';
      return;
    }
    var st = dongStats();
    nav.hidden = false;
    if (!st.total) {
      nav.innerHTML = '<span class="dnote">이 구는 아직 조사 전입니다</span>';
      return;
    }
    var html = '<button class="chip dong' + (S.dong === 'all' ? ' on' : '') + '" data-g="all">전체 <b>' + st.total + '</b></button>';
    html += st.list.map(function (d) {
      return '<button class="chip dong' + (S.dong === d.name ? ' on' : '') + '" data-g="' + esc(d.name) +
        '" title="' + esc(dongLabel(d.name)) + ' · ' + d.n + '곳">' + esc(dongLabel(d.name)) +
        ' <b>' + d.n + '</b></button>';
    }).join('');
    nav.innerHTML = html;
  }

  /* ═══════════════ 1. 화면 골격 ═══════════════ */
  function renderChips() {
    var gu = $('#guChips');
    var html;
    if (isBusan()) {
      // 부산 1단: 노선 칩 (노선 색 점 + 건수)
      html = '<button class="chip" data-d="all">' + esc(regionDef().allLabel) + ' <b>' + META.total + '</b></button>';
      (META.lines || []).forEach(function (l) {
        if (!l.n) return;
        html += '<button class="chip" data-d="' + esc(l.key) + '" style="--c:' + esc(l.color) + '" title="' +
          esc(l.name) + ' · ' + l.n + '곳"><span class="dot"></span>' + esc(l.name) + ' <b>' + l.n + '</b></button>';
      });
    } else {
      html = '<button class="chip on" data-d="all">대구 전체 <b>' + META.total + '</b></button>';
      (META.districts || []).forEach(function (d) {
        html += '<button class="chip' + (d.n ? '' : ' zero') + '" data-d="' + esc(d.name) + '" title="' +
          esc(d.name) + ' · ' + d.n + '곳">' + esc(d.name) + ' <b>' + (d.n || '–') + '</b></button>';
      });
    }
    gu.innerHTML = html;

    var ty = $('#typeChips');
    ty.innerHTML = '<button class="chip on" data-t="all">전체 <b>' + META.total + '</b></button>' +
      typeOrder().map(function (t) {
        var n = (META.types || []).filter(function (x) { return x.name === t; })[0];
        return '<button class="chip" data-t="' + t + '" style="--c:' + COLORS[t] + '">' +
          '<span class="dot"></span>' + t + ' <b>' + (n ? n.n : '') + '</b></button>';
      }).join('');
  }

  function buildChips() {
    renderChips();
    var gu = $('#guChips');
    gu.addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      setDistrict(b.dataset.d);
    });
    var ty = $('#typeChips');
    ty.addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      setType(b.dataset.t);
    });
    var dn = $('#dongChips');
    dn.addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      setDong(b.dataset.g);
    });
  }

  function updateChips() {
    var vis = visibleItems();
    document.querySelectorAll('#guChips .chip').forEach(function (c) {
      c.classList.toggle('on', c.dataset.d === S.district);
    });
    renderDongChips();
    document.querySelectorAll('#typeChips .chip').forEach(function (c) {
      c.classList.toggle('on', c.dataset.t === S.type);
      c.classList.toggle('t-on', c.dataset.t !== 'all' && c.dataset.t === S.type);
    });
    // 유형 칩 숫자는 현재 구·시(부산: 노선)·동(부산: 구·군)·검색어 기준으로
    var base = ITEMS.filter(function (i) {
      return inDistrict(i) && inSub(i) && matchesQuery(i);
    });
    document.querySelectorAll('#typeChips .chip').forEach(function (c) {
      var b = c.querySelector('b'); if (!b) return;
      var t = c.dataset.t;
      b.textContent = t === 'all' ? base.length : base.filter(function (i) { return i.t === t; }).length;
    });
    $('#totalChip').textContent = (S.district === 'all' && S.dong === 'all' && S.type === 'all' && !S.q.trim())
      ? META.total + '곳' : vis.length + '곳';
    $('#totalChip').title = vis.length + '곳 표시 중';
    renderFilterSummary();
  }

  function matchesDong(i) {
    if (S.dong === 'all') return true;
    var toks = dongTokens(i.dg);
    if (!toks.length) return S.dong === DONG_NONE;
    return toks.indexOf(S.dong) >= 0;
  }

  function matchesQuery(i) {
    var n = norm(S.q);
    if (!n) return true;
    return norm(nameHay(i).join(' ')).indexOf(n) >= 0;
  }

  function visibleItems() {
    return ITEMS.filter(function (i) {
      return inDistrict(i) && inSub(i) && matchesQuery(i) &&
             (S.type === 'all' || i.t === S.type);
    });
  }

  function setDistrict(name) {
    S.district = name;
    S.dong = 'all';                       // 구(부산: 노선)를 바꾸면 아래 선택은 초기화
    if (S.sel && name !== 'all' && !inDistrict(S.sel)) closeCard();
    updateChips();
    if (!S.map) { if (name !== 'all') toast('키를 넣으면 지도가 이동합니다'); return; }
    if (name === 'all') { goHome(); }
    else {
      var its = ITEMS.filter(function (i) { return isBusan() ? i.lnk === name : i.sg === name; });
      if (!its.length) {
        var c = (META.centers || {})[name];
        if (c) { S.map.setCenter(new kakao.maps.LatLng(c[0], c[1])); S.map.setLevel(8); }
        toast(name + '은(는) 아직 조사 전입니다');
      } else {
        flyBounds(its);
      }
    }
    renderPins();
  }

  function setType(t) {
    S.type = t;
    updateChips();
    renderPins();
    if (S.sel && t !== 'all' && S.sel.t !== t) closeCard();
  }

  function setDong(name) {
    S.dong = name || 'all';
    if (S.sel && !(visibleItems().some(function (i) { return i.i === S.sel.i; }))) closeCard();
    updateChips();
    renderPins();
    var its = visibleItems();
    if (S.map && its.length) flyBounds(its);
    if (!its.length) toast('조건에 맞는 상권이 없습니다');
  }

  /* ─────────── 필터 접기·펼치기 ─────────── */
  function renderFilterSummary() {
    var txt;
    if (S.district === 'all') txt = regionDef().allLabel;
    else if (isBusan()) { var li = lineInfo(S.district); txt = li ? li.name : S.district; }
    else txt = S.district;
    if (S.district !== 'all' && S.dong !== 'all') txt += ' · ' + (isBusan() ? S.dong : dongLabel(S.dong));
    if (S.type !== 'all') txt += ' · ' + S.type;
    if (S.q.trim()) txt += " · '" + S.q.trim() + "'";
    var t = $('#fsumTxt'); if (t) t.textContent = txt;
    var c = $('#fsumCnt'); if (c) c.textContent = visibleItems().length + '곳';
    var s = $('#fsum'); if (s) s.title = txt + ' · 필터 펼치기';
  }

  function setFolded(on) {
    S.folded = !!on;
    document.body.classList.toggle('folded', S.folded);
    var b = $('#filterBtn');
    if (b) { b.setAttribute('aria-expanded', String(!S.folded)); b.title = S.folded ? '필터 펼치기' : '필터 접기'; }
    var s = $('#fsum');
    if (s) { s.hidden = !S.folded; s.setAttribute('aria-expanded', String(S.folded)); }
    renderFilterSummary();
    if (S.map) setTimeout(function () { try { S.map.relayout(); } catch (e) {} renderPins(); }, 260);
  }
  function toggleFilters() { setFolded(!S.folded); }

  function goHome() {
    if (!S.map) return;
    flyBounds(ITEMS);
  }

  function flyBounds(items) {
    if (!items.length) return;
    if (items.length === 1) {
      S.map.setCenter(new kakao.maps.LatLng(items[0].lat, items[0].lon));
      S.map.setLevel(5, { animate: true });
      return;
    }
    var b = new kakao.maps.LatLngBounds();
    items.forEach(function (i) { b.extend(new kakao.maps.LatLng(i.lat, i.lon)); });
    var sp = sidePad();
    S.map.setBounds(b, 84, sp, 150, sp);
  }

  // 좌우 여백 — 폰(좁은 화면)에서 여백을 크게 잡으면 한 단계 더 멀리(레벨 11) 잡혀 대구가 손톱만 해진다
  function sidePad() {
    var w = ($('#map') && $('#map').clientWidth) || window.innerWidth;
    return w < 600 ? 14 : (w < 840 ? 32 : 52);
  }

  /* ═══════════════ 2. 핀 그리기 ═══════════════ */
  function clearOverlays() {
    S.overlays.forEach(function (o) { try { o.setMap(null); } catch (e) {} });
    S.overlays = [];
  }

  function overlay(latlng, el, z) {
    var ov = new kakao.maps.CustomOverlay({
      position: latlng, content: el, xAnchor: 0, yAnchor: 0, zIndex: z || 1, clickable: true
    });
    ov.setMap(S.map);
    S.overlays.push(ov);
    return ov;
  }

  function renderPins() {
    if (!S.map) return;
    ensureSpreads();
    clearOverlays();
    var level = S.map.getLevel();
    var items = visibleItems();
    var cluster = level >= 6;
    var cell = level >= 9 ? 64 : (level >= 8 ? 58 : (level >= 7 ? 50 : 44));

    var proj = S.map.getProjection && S.map.getProjection();
    var cp = proj && proj.containerPointFromCoords ? function (ll) { return proj.containerPointFromCoords(ll); } : null;

    // 화면 밖 핀은 그리지 않는다(드래그할 때 전체 핀을 매 프레임 옮기지 않도록)
    var mw = $('#map').clientWidth || 390, mh = $('#map').clientHeight || 600;
    if (cp) {
      items = items.filter(function (it) {
        var p = cp(new kakao.maps.LatLng(plat(it), plon(it)));
        return p.x > -90 && p.x < mw + 90 && p.y > -110 && p.y < mh + 110;
      });
    }

    if (!cluster) {
      // 가까이 보면 개별 핀. 이름표는 화면에 겹치지 않게 골라서 붙인다.
      var center = S.map.getCenter();
      var c = { lat: center.getLat(), lon: center.getLng() };
      var canvas = $('#map');
      var cw = canvas.clientWidth || 390, ch = canvas.clientHeight || 600;
      var cap = level <= 3 ? 80 : (level === 4 ? 34 : 16);
      var boxes = [], labelled = {};
      if (S.sel) labelled[S.sel.i] = 1;
      items.slice().sort(function (a, b) { return hav(c, a) - hav(c, b); }).forEach(function (it) {
        if (Object.keys(labelled).length >= cap + (S.sel ? 1 : 0)) return;
        if (labelled[it.i]) return;
        var p = cp ? cp(new kakao.maps.LatLng(plat(it), plon(it))) : null;
        if (!p) return;
        if (p.x < -30 || p.x > cw + 30 || p.y < 62 || p.y > ch - 6) return;
        var txt = pinText(it);
        var w = Math.min(132, txt.length * 6.9 + 12), h = 19;
        var bx = p.x - w / 2, by = p.y - 30 - h;
        for (var i = 0; i < boxes.length; i++) {
          var b = boxes[i];
          if (bx < b[0] + b[2] + 4 && bx + w + 4 > b[0] && by < b[1] + b[3] + 2 && by + h + 2 > b[1]) return;
        }
        boxes.push([bx, by, w, h]);
        labelled[it.i] = 1;
      });
      items.forEach(function (it) { drawPin(it, level, !!labelled[it.i]); });
      return;
    }

    // 줌 레벨이 낮으면(멀면) 묶어서 표시
    var buckets = {};
    items.forEach(function (it) {
      var p = cp ? cp(new kakao.maps.LatLng(plat(it), plon(it))) : { x: plon(it) * 1000, y: -plat(it) * 1000 };
      var key = Math.floor(p.x / cell) + ':' + Math.floor(p.y / cell);
      (buckets[key] = buckets[key] || []).push(it);
    });
    // 격자 경계에 걸친 묶음이 서로 겹치지 않게 한 번 더 합친다
    var groups = [];
    Object.keys(buckets).forEach(function (k) {
      var arr = buckets[k], la = 0, lo = 0;
      arr.forEach(function (it) { la += plat(it); lo += plon(it); });
      la /= arr.length; lo /= arr.length;
      var p = cp ? cp(new kakao.maps.LatLng(la, lo)) : { x: 0, y: 0 };
      for (var i = 0; i < groups.length; i++) {
        var g = groups[i];
        if (Math.hypot(g.px - p.x, g.py - p.y) < 31) {
          var n = g.items.length + arr.length;
          g.lat = (g.lat * g.items.length + la * arr.length) / n;
          g.lon = (g.lon * g.items.length + lo * arr.length) / n;
          g.items = g.items.concat(arr);
          var q = cp ? cp(new kakao.maps.LatLng(g.lat, g.lon)) : { x: 0, y: 0 };
          g.px = q.x; g.py = q.y;
          return;
        }
      }
      groups.push({ lat: la, lon: lo, px: p.x, py: p.y, items: arr });
    });
    groups.forEach(function (g) {
      var arr = g.items;
      if (arr.length === 1) { drawPin(arr[0], level, false); return; }
      if (arr.length === 2 && level >= 7) { arr.forEach(function (it) { drawPin(it, level, false); }); return; }
      var cnt = {};
      if (isBusan()) {
        // 부산 탭: 핀 색 = 노선 색. 클러스터는 가장 많은 노선 색을 쓴다.
        arr.forEach(function (it) { cnt[it.lnk] = (cnt[it.lnk] || 0) + 1; });
        var ltop = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0];
        drawCluster(new kakao.maps.LatLng(g.lat, g.lon), arr.length, lineColor(ltop), arr);
        return;
      }
      arr.forEach(function (it) { cnt[it.t] = (cnt[it.t] || 0) + 1; });
      var top = TYPE_ORDER.slice().sort(function (a, b) { return (cnt[b] || 0) - (cnt[a] || 0); })[0];
      drawCluster(new kakao.maps.LatLng(g.lat, g.lon), arr.length, COLORS[top], arr);
    });
  }

  function pinText(it) {
    return (it.pl || it.k) + (it.dup && it.ln ? ' ' + it.ln : '');
  }

  function drawPin(it, level, label) {
    var el = document.createElement('div');
    el.className = 'pinwrap' + (S.sel && S.sel.i === it.i ? ' sel' : '');
    el.setAttribute('data-k', it.uk);
    var showLabel = label || (S.sel && S.sel.i === it.i);
    el.innerHTML = (showLabel ? '<span class="plab">' + esc(pinText(it)) + '</span>' : '') +
      '<span class="pin" style="--c:' + itemColor(it) + '"></span>';
    el.addEventListener('click', function (e) { e.stopPropagation(); choose(it); });
    overlay(new kakao.maps.LatLng(plat(it), plon(it)), el, S.sel && S.sel.i === it.i ? 12 : 2);
  }

  function drawCluster(ll, n, color, arr) {
    var size = n < 6 ? 28 : n < 20 ? 33 : n < 60 ? 39 : 45;
    var el = document.createElement('div');
    el.className = 'cl' + (n >= 40 ? ' big' : '') + (n >= 120 ? ' ring' : '');
    el.style.cssText = '--c:' + color + ';width:' + size + 'px;height:' + size + 'px';
    el.innerHTML = '<b>' + (n > 999 ? '999+' : n) + '</b>';
    el.title = arr.slice(0, 6).map(function (x) { return x.k; }).join(', ') + (arr.length > 6 ? ' 외 ' + (arr.length - 6) : '');
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      if (n === 1) { choose(arr[0]); return; }
      S.map.setCenter(ll);
      S.map.setLevel(Math.max(3, S.map.getLevel() - 2), { animate: true });
    });
    overlay(ll, el, 3);
  }

  /* ═══════════════ 3. 이동 연출 ═══════════════ */
  function buildPath(a, b, mode) {
    var N = mode === 'plane' ? 46 : (mode === 'train' ? 34 : 28);
    var dx = b.lon - a.lon, dy = b.lat - a.lat;
    var len = Math.hypot(dx, dy) || 1e-6;
    var nx = -dy / len, ny = dx / len;
    var bend = { walk: 0.035, car: 0.10, train: 0.07, plane: 0.18 }[mode] * len;
    var side = mode === 'plane' ? -1 : 1;
    var mx = (a.lon + b.lon) / 2 + nx * bend * side;
    var my = (a.lat + b.lat) / 2 + ny * bend * side;
    var pts = [];
    for (var i = 0; i <= N; i++) {
      var t = i / N, u = 1 - t;
      var lon = u * u * a.lon + 2 * u * t * mx + t * t * b.lon;
      var lat = u * u * a.lat + 2 * u * t * my + t * t * b.lat;
      if (mode === 'walk') {                       // 살짝 흔들리며 걷는 느낌
        var w = Math.sin(t * Math.PI * 5) * len * 0.008;
        lon += nx * w; lat += ny * w;
      }
      pts.push(new kakao.maps.LatLng(lat, lon));
    }
    return pts;
  }

  function travelTo(it) {
    if (!S.map) { openCard(it); return; }
    var from = S.pos || (function () {
      var c = S.map.getCenter();
      var p = { lat: c.getLat(), lon: c.getLng() };
      p.sg = nearestSg(p);
      return p;
    })();
    var mode = modeFor(from, it);
    var km = hav(from, it);
    if (km < 0.03) { S.pos = { lat: it.lat, lon: it.lon, sg: it.sg }; focusItem(it); return; }

    S.busy = true;
    if (S.sel) { S.sel = null; closeCard(); }   // 이전 카드는 닫고 지도 전체를 보여 준다
    closeSearch();
    var pill = $('#travPill'), bar = $('#tpBar');
    $('#tpE').textContent = MODE[mode].e;
    $('#tpT').textContent = MODE[mode].n;
    pill.classList.add('on');
    bar.style.width = '0%';

    var pts = buildPath(from, it, mode);
    var line = new kakao.maps.Polyline({
      path: pts.slice(0, 1), strokeWeight: mode === 'walk' ? 3 : 4,
      strokeColor: MODE[mode].c, strokeOpacity: 0.85,
      strokeStyle: mode === 'walk' ? 'shortdash' : 'solid'
    });
    line.setMap(S.map);

    var emo = document.createElement('div');
    emo.className = 'trav ' + mode;
    emo.textContent = MODE[mode].e;
    var emoOv = new kakao.maps.CustomOverlay({
      position: pts[0], content: emo, xAnchor: 0, yAnchor: 0, zIndex: 60
    });
    emoOv.setMap(S.map);

    // 카메라: 두 지점이 한 화면에 들어오게
    if (mode === 'walk') {
      S.map.setCenter(new kakao.maps.LatLng((from.lat + it.lat) / 2, (from.lon + it.lon) / 2));
      S.map.setLevel(km < 0.45 ? 4 : 5, { animate: true });
    } else {
      var bnd = new kakao.maps.LatLngBounds();
      bnd.extend(new kakao.maps.LatLng(from.lat, from.lon));
      bnd.extend(new kakao.maps.LatLng(it.lat, it.lon));
      S.map.setBounds(bnd, 90, 60, 170, 60);
    }

    var dur = travelDur(mode, km), t0 = performance.now();
    S.trav = { mode: mode };

    function frame(now) {
      var raw = Math.min(1, (now - t0) / dur);
      var e = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;  // easeInOutCubic
      var idx = Math.min(pts.length - 1, Math.round(e * (pts.length - 1)));
      emoOv.setPosition(pts[idx]);
      line.setPath(pts.slice(0, idx + 1));
      bar.style.width = (e * 100).toFixed(1) + '%';
      $('#tpD').textContent = fmtKm(km * (1 - e)) + ' 남음';
      if (raw < 1) { S.trav.raf = requestAnimationFrame(frame); }
      else { arrive(it, line, emoOv, mode); }
    }
    S.trav.raf = requestAnimationFrame(frame);
  }

  function travelDur(mode, km) {
    var d = MODE[mode].dur;
    var s = Math.min(1, Math.log10(Math.max(0.05, km) + 1) / 1.6);
    return d[0] + (d[1] - d[0]) * s;
  }

  function nearestSg(p) {
    var best = null, bd = 1e9;
    ITEMS.forEach(function (i) {
      var d = Math.abs(i.lat - p.lat) + Math.abs(i.lon - p.lon);
      if (d < bd) { bd = d; best = i; }
    });
    return best ? best.sg : '대구';
  }

  function arrive(it, line, emoOv, mode) {
    emoOv.setMap(null);
    $('#tpT').textContent = '도착';
    $('#tpD').textContent = isBusan() ? (it.lab || it.k) : it.k;
    $('#tpBar').style.width = '100%';
    setTimeout(function () { $('#travPill').classList.remove('on'); }, 700);
    setTimeout(function () { try { line.setMap(null); } catch (e) {} }, 420);

    S.map.panTo(new kakao.maps.LatLng(it.lat, it.lon));
    var lv = CFG.ARRIVE_LEVEL;
    if (mode === 'train' || mode === 'plane') lv = Math.max(CFG.ARRIVE_LEVEL, 5);
    S.map.setLevel(lv, { animate: true });

    setTimeout(function () {
      S.pos = { lat: it.lat, lon: it.lon, sg: it.sg };
      S.busy = false;
      S.trav = null;
      openCard(it);
    }, 460);
  }

  function choose(it) {
    if (!it) return;
    if (S.busy) return;
    // 다른 구·시/유형(부산: 노선·구·군)으로 넘어가면 필터를 풀어 목적지 핀이 보이게 한다
    if ((S.district !== 'all' && !inDistrict(it)) || (S.type !== 'all' && it.t !== S.type) || !inSub(it)) {
      S.district = 'all'; S.dong = 'all'; S.type = 'all'; updateChips();
    }
    if (S.sel && S.sel.i === it.i) { openCard(it); return; }
    if (!S.map) { openCard(it); return; }
    travelTo(it);
  }

  /* ═══════════════ 4. 상세 카드 ═══════════════ */
  function verdictText(it) {
    var t = String(it.rt || '').trim();
    t = t.replace(/^판정\s*[—:·-]\s*/, '').replace(/^판정은\s*/, '').replace(/^판정\s+/, '');
    if (!t) t = it.rec === 'buy' ? '매매 추천' : (it.rec === 'hold' ? '보류' : '판정 자료 없음');
    return trimCut(t);
  }

  // 데이터의 판정 요약은 앞부분만 잘라 온 것이 많다('…수익률은 0.78~2.86%이고 확').
  // 문장이 중간에서 끊겼으면 끊긴 조각을 정리하고 '…'를 붙여, 전문은 PDF·MD에서 보게 한다.
  function trimCut(t) {
    var cutNum = /\d\.$/.test(t);                 // '…수익률은 1.02~7.' 처럼 숫자 중간에서 끊김
    if (!cutNum && (/[.)）\]%!?…]$/.test(t) || /(없음|미달|검토|보류|가정|\d건)$/.test(t))) return t;
    if (cutNum) {
      t = t.replace(/\s*\S*\d\.$/, '');            // 끊긴 숫자 토막은 통째로 뺀다
    } else {
      var b = t.lastIndexOf('. ');
      if (b > 0 && t.length - b < 14) return t.slice(0, b + 1);   // 끊긴 꼬리가 짧으면 앞 문장까지만
      t = t.replace(/\s+[\d,.]+$/, '').replace(/\s+[가-힣]{1,2}$/, '');   // 단위 없는 숫자·한두 글자 토막
    }
    return t.replace(/[\s—·,:-]+$/, '') + '…';
  }

  // 4자리 이상 숫자에 쉼표(1680만 → 1,680만). 소수점 아래는 건드리지 않는다.
  function fmtNum(v) {
    return String(v || '').replace(/(^|[^\d.,])(\d{4,})(?=[^\d,]|$)/g, function (m, p, n) {
      return p + n.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    });
  }
  function recLabel(rec) { return rec === 'buy' ? '추천' : rec === 'hold' ? '보류' : '판정'; }

  function kakaoLink(it) {
    var name = it.lab || it.k;
    return 'https://map.kakao.com/link/to/' + encodeURIComponent(name) + ',' + it.lat + ',' + it.lon;
  }

  function cardHTML(it) {
    var title = it.lab || it.k;
    var code = (it.nm && it.nm !== title) ? it.nm : (it.dup ? it.ln : '');
    var sub = [it.sg, it.dg, it.ln].filter(Boolean);
    var rec = it.rec || 'none';
    var v = verdictText(it);
    var r = fmtNum(it.r), s = fmtNum(it.s);
    var hasR = !!r, hasS = !!s, hasH = !!it.h, hasRate = !!it.rate;
    // 값이 길면(범위 표기 등) 카드 칸에서 잘리지 않게 글자를 줄인다
    var mc = function (v) { return String(v || '').length > 9 ? ' long' : ''; };
    // 부산 카드에만 있는 보조 줄 — 1층 자료가 없어 3층 월세를 실은 경우(rn) · 승하차(rd)
    var extra = [];
    if (it.rn) extra.push(esc(it.rn));
    if (it.rd) extra.push('승하차 <b>' + esc(it.rd) + '</b>');
    var acts = '';
    if (it.url) acts += '<a class="primary" href="' + esc(it.url) + '" target="_blank" rel="noopener">📄 PDF 보고서 열기</a>';
    if (it.murl) acts += '<a href="' + esc(it.murl) + '" target="_blank" rel="noopener">📝 MD 요약</a>';
    if (it.durl) acts += '<a href="' + esc(it.durl) + '" target="_blank" rel="noopener">📁 Google Drive</a>';
    acts += '<a href="' + esc(kakaoLink(it)) + '" target="_blank" rel="noopener">🗺️ 카카오맵 길찾기</a>';
    var foot = isBusan()
      ? '다른 상권을 누르면 거리에 따라 🚶 도보 · 🚗 자동차로 이동합니다.<br>' +
        '자료: 부산 상가시세조사 (2026-12) · PDF·MD는 GitHub 저장소에서 열립니다.' +
        (it.durl ? ' · Google Drive 링크 포함.' : '') +
        (it.apx ? '<br>※ 이 단지 핀은 기준역 주변의 근사 위치입니다.' : '')
      : '다른 상권을 누르면 거리에 따라 🚶 도보 · 🚗 자동차 · 🚆 기차 · ✈️ 비행기로 이동합니다.<br>' +
        '자료: 대구 상가시세조사 (2026-12) · PDF·MD는 Google Drive에서 열립니다.';
    return '' +
      '<div class="s-head">' +
        '<div class="l">' +
          '<div class="badges"><span class="tag t-' + esc(it.t) + '">' + esc(it.t) + '</span>' +
            (code ? '<span class="code">' + esc(code) + '</span>' : '') + '</div>' +
          '<h2>' + esc(title) + '</h2>' +
          '<div class="s-sub">' + sub.map(function (x) { return '<em>' + esc(x) + '</em>'; }).join('<span>·</span>') + '</div>' +
        '</div>' +
        '<button class="x" id="shClose" aria-label="닫기">✕</button>' +
      '</div>' +
      '<div class="mets">' +
        '<div><i title="계약면적 평당 월세">1층 월세</i><b class="' + (hasR ? mc(r).trim() : 'na') + '">' + esc(r || '—') + '</b></div>' +
        '<div><i title="전용면적 평당 매매가">1층 매매</i><b class="' + (hasS ? mc(s).trim() : 'na') + '">' + esc(s || '—') + '</b></div>' +
        '<div><i>수익률</i><b class="' + (hasRate ? '' : 'na') + '">' + esc(it.rate || '—') + '</b></div>' +
        '<div class="wide"><i>배후 세대</i><b class="' + (hasH ? '' : 'na') + '">' + esc(it.h || '—') + '</b>' +
          '<span class="unit">월세 계약평당 · 매매 전용평당</span></div>' +
      '</div>' +
      (extra.length ? '<p class="rate-note">' + extra.join(' · ') + '</p>' : '') +
      '<div class="verdict ' + rec + '"><span class="vl">' + recLabel(rec) + '</span><p>' + esc(v) + '</p></div>' +
      '<div class="acts">' + acts + '</div>' +
      '<p class="s-foot">' + foot + '</p>';
  }

  function openCard(it) {
    var sheet = $('#sheet');
    $('#sheetIn').innerHTML = cardHTML(it);
    sheet.classList.add('on');
    $('#scrim').classList.add('on');
    document.body.classList.add('card');
    if (!S.map) $('#fallback').hidden = true;   // 지도가 없을 때 안내 카드가 뒤에 비치지 않게
    S.sel = it;
    renderPins();
    var btn = $('#shClose');
    if (btn) btn.addEventListener('click', closeCard);
    writeUrl(it.uk);
    if (S.map) setTimeout(function () { recenterForCard(it); }, 300);
  }

  // 주소 표시 — 대구는 기존 그대로(?item=…), 부산은 ?region=busan(&item=…)
  function writeUrl(itemUk) {
    if (!isBusan()) {
      try { history.replaceState(null, '', itemUk ? '?item=' + encodeURIComponent(itemUk) : location.pathname + (params.get('key') ? '?key=' + params.get('key') : '')); } catch (e) {}
      return;
    }
    var qs = ['region=busan'];
    if (params.get('key')) qs.push('key=' + encodeURIComponent(params.get('key')));
    if (itemUk) qs.push('item=' + encodeURIComponent(itemUk));
    try { history.replaceState(null, '', '?' + qs.join('&')); } catch (e) {}
  }

  function closeCard() {
    $('#sheet').classList.remove('on');
    $('#scrim').classList.remove('on');
    document.body.classList.remove('card');
    if (!S.map) $('#fallback').hidden = false;
    S.sel = null;
    writeUrl(null);
    if (S.map) renderPins();
  }

  /* ═══════════════ 5. 검색 ═══════════════ */
  var hits = [], hitCur = -1;
  function searchList(q) {
    var n = norm(q);
    if (!n) return [];
    var out = [];
    ITEMS.forEach(function (it) {
      var hay = norm(nameHay(it).join(' '));
      if (hay.indexOf(n) < 0) return;
      var sc = 0;
      if (norm(it.k).indexOf(n) === 0) sc += 6;
      if (norm(it.lab).indexOf(n) === 0) sc += 4;
      if (norm(it.dg).indexOf(n) === 0) sc += 3;
      if (norm(it.ln).indexOf(n) === 0) sc += 2;
      if (it.t === '역세권') sc += 1;
      out.push({ it: it, sc: sc });
    });
    out.sort(function (a, b) { return b.sc - a.sc || a.it.k.localeCompare(b.it.k); });
    return out.slice(0, 9).map(function (x) { return x.it; });
  }

  function renderSearch(q) {
    var drop = $('#drop');
    hits = searchList(q);
    hitCur = hits.length ? 0 : -1;
    if (!q.trim()) { drop.classList.remove('on'); drop.innerHTML = ''; return; }
    if (!hits.length) {
      drop.innerHTML = '<div class="em">‘' + esc(q) + '’ 검색 결과가 없습니다</div>';
      drop.classList.add('on');
      return;
    }
    drop.innerHTML = hits.map(function (it, i) {
      var title = (it.lab || it.k) + lineTag(it);
      return '<div class="hit' + (i === 0 ? ' cur' : '') + '" data-i="' + i + '" role="option">' +
        '<span class="tag t-' + esc(it.t) + '">' + esc(it.t) + '</span>' +
        '<span class="t">' + esc(title) + '</span>' +
        '<span class="s">' + esc(it.sg) + (it.dg ? ' ' + esc(it.dg) : '') + '</span></div>';
    }).join('');
    drop.classList.add('on');
  }

  function closeSearch() {
    $('#drop').classList.remove('on');
    $('#q').blur();
  }

  function pickHit(i) {
    var it = hits[i]; if (!it) return;
    var hadQ = !!S.q;
    $('#q').value = '';
    S.q = '';
    closeSearch();
    if (!inDistrict(it) || !inSub(it)) { S.district = 'all'; S.dong = 'all'; updateChips(); }
    else if (hadQ) { updateChips(); renderPins(); }
    choose(it);
  }

  function bindSearch() {
    var q = $('#q'), drop = $('#drop'), qt = null;
    q.addEventListener('input', function () {
      renderSearch(q.value);
      S.q = q.value;                      // 검색어도 핀·목록 필터로 함께 건다(AND)
      clearTimeout(qt);
      qt = setTimeout(function () { updateChips(); renderPins(); }, 180);
    });
    q.addEventListener('focus', function () { if (q.value.trim()) renderSearch(q.value); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!hits.length) return;
        e.preventDefault();
        hitCur = (hitCur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
        drop.querySelectorAll('.hit').forEach(function (h, i) { h.classList.toggle('cur', i === hitCur); });
      } else if (e.key === 'Enter') {
        e.preventDefault(); pickHit(hitCur < 0 ? 0 : hitCur);
      } else if (e.key === 'Escape') { closeSearch(); }
    });
    drop.addEventListener('mousedown', function (e) {
      var h = e.target.closest('.hit'); if (!h) return;
      e.preventDefault(); pickHit(+h.dataset.i);
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.searchrow')) drop.classList.remove('on');
    });
  }

  /* ═══════════════ 6. 카카오맵 ═══════════════ */
  function regionHome() {
    if (isBusan()) {
      var c = META.center || { lat: 35.18, lon: 129.06 };
      return { lat: c.lat, lon: c.lon, level: 8 };
    }
    return CFG.HOME;
  }

  function initMap() {
    var home = regionHome();
    var map = new kakao.maps.Map($('#map'), {
      center: new kakao.maps.LatLng(home.lat, home.lon),
      level: home.level
    });
    S.map = map;
    map.setMapTypeId(kakao.maps.MapTypeId.ROADMAP);
    kakao.maps.event.addListener(map, 'idle', function () { renderPins(); });
    kakao.maps.event.addListener(map, 'zoom_changed', function () { renderPins(); });

    S.ready = true;
    $('#fallback').hidden = true;
    // 배포본(config.js)에 키가 들어 있으면 방문자에게 '키' 버튼은 필요 없다 — 키가 없거나 실패했을 때만 보인다
    $('#keyBtn').hidden = !!String(CFG.KAKAO_JS_KEY || '').trim();
    document.body.classList.remove('nomap');
    fitAll();
    renderPins();
    updateChips();
    setTimeout(function () { try { map.relayout(); } catch (e) {} }, 120);

    // 딥링크 ?item=범물역  /  ?d=수성구  /  ?t=단지내
    if (!applyDeepLink()) showHint();
  }

  // 주소의 ?d= ?g= ?t= ?item= (부산은 ?region=busan&line=…&gu=…&t=…&item=…) 을 반영. 카드를 열었으면 true
  function applyDeepLink() {
    if (isBusan()) {
      var t = params.get('t'); if (t && typeOrder().indexOf(t) >= 0) { S.type = t; updateChips(); }
      var line = params.get('line') || params.get('d');
      if (line && line !== 'all' && lineInfo(line)) { S.district = line; if (S.map) setDistrict(line); else updateChips(); }
      var gu = params.get('gu') || params.get('g');
      if (gu && S.district !== 'all') { S.dong = gu; if (S.map) setDong(gu); else updateChips(); }
      var ikb = params.get('item');
      var itb = ikb ? (IDX[ikb] || IDX[decodeURIComponent(ikb)]) : null;
      if (itb) { focusItem(itb); return true; }
      return false;
    }
    var d = params.get('d'); if (d) { S.district = d; if (S.map) setDistrict(d); else updateChips(); }
    var g = params.get('g'); if (g && S.district !== 'all' && dongTokens(g).length) { S.dong = dongTokens(g)[0]; if (S.map) setDong(S.dong); else updateChips(); }
    var t = params.get('t'); if (t && TYPE_ORDER.indexOf(t) >= 0) { S.type = t; updateChips(); }
    var ik = params.get('item');
    var it = ik ? (IDX[ik] || IDX[decodeURIComponent(ik)]) : null;
    if (it) { focusItem(it); return true; }
    return false;
  }

  function fitAll() {
    if (!S.map || !ITEMS.length) return;
    var b = new kakao.maps.LatLngBounds();
    ITEMS.forEach(function (i) { b.extend(new kakao.maps.LatLng(i.lat, i.lon)); });
    var sp = Math.min(sidePad(), 46);
    try { S.map.setBounds(b, 70, sp, 150, sp); } catch (e) {}
  }

  // 카드에 가려지지 않게 핀을 화면 위쪽(모바일)·왼쪽(데스크톱)으로 살짝 옮긴다
  function recenterForCard(it) {
    if (!S.map || !S.map.getProjection) return;
    try {
      var proj = S.map.getProjection();
      if (!proj || !proj.containerPointFromCoords) return;
      var a = proj.containerPointFromCoords(new kakao.maps.LatLng(it.lat, it.lon));
      var b = proj.containerPointFromCoords(new kakao.maps.LatLng(it.lat + 0.01, it.lon));
      var c = proj.containerPointFromCoords(new kakao.maps.LatLng(it.lat, it.lon + 0.01));
      var pxLat = Math.abs(b.y - a.y) / 0.01, pxLon = Math.abs(c.x - a.x) / 0.01;
      if (!pxLat || !pxLon) return;
      var mobile = window.innerWidth < 840;
      var dLat = mobile ? 150 / pxLat : 0;
      var dLon = mobile ? 0 : 200 / pxLon;
      if (!dLat && !dLon) return;
      S.map.panTo(new kakao.maps.LatLng(it.lat - dLat, it.lon + dLon));
    } catch (e) {}
  }

  function focusItem(it) {
    if (S.district !== 'all' && !inDistrict(it)) { S.district = 'all'; S.dong = 'all'; S.type = 'all'; updateChips(); }
    else if (isBusan() && ((S.dong !== 'all' && it.sg !== S.dong) || (S.type !== 'all' && it.t !== S.type))) { S.dong = 'all'; S.type = 'all'; updateChips(); }
    if (!S.map) { openCard(it); return; }
    S.map.setCenter(new kakao.maps.LatLng(it.lat, it.lon));
    S.map.setLevel(CFG.ARRIVE_LEVEL, { animate: false });
    S.pos = { lat: it.lat, lon: it.lon, sg: it.sg };
    openCard(it);
  }

  function showHint() {
    if (S.hintShown) return; S.hintShown = true;
    var h = $('#hint');
    h.classList.add('on');
    setTimeout(function () { h.classList.remove('on'); }, 3800);
  }

  /* ═══════════════ 7. 키 설정 / SDK 로드 ═══════════════ */
  function resolveKey() {
    var q = params.get('key');
    if (q) { try { localStorage.setItem('kakao_js_key', q.trim()); } catch (e) {} return q.trim(); }
    try { var s = localStorage.getItem('kakao_js_key'); if (s) return s.trim(); } catch (e) {}
    return String(CFG.KAKAO_JS_KEY || '').trim();
  }

  function openModal(opt) {
    opt = opt || {};
    $('#mErr').classList.remove('on');
    if (opt.error) { $('#mErr').textContent = opt.error; $('#mErr').classList.add('on'); }
    if (opt.title) $('#mTitle').textContent = opt.title;
    $('#modal').classList.add('on');
    setTimeout(function () { $('#keyInput').focus(); }, 60);
  }
  function closeModal() { $('#modal').classList.remove('on'); }

  function bootMap() {
    S.key = resolveKey();
    if (!S.key && params.get('mock') !== '1') {
      $('#fallback').hidden = false;
      $('#keyBtn').hidden = true;
      document.body.classList.add('nomap');
      updateChips();
      applyDeepLink();          // 지도가 없어도 카드는 열어 준다
      openModal({});
      return;
    }
    loadSdk(S.key);
  }

  function sdkFail(msg) {
    if (S.ready) return;
    S.map = null;
    $('#fallback').hidden = false;
    $('#keyBtn').hidden = false;
    openModal({ error: msg || '카카오맵을 열지 못했습니다. 키와 사이트 도메인 등록을 확인해 주세요.' });
  }

  function loadSdk(key) {
    $('#fallback').hidden = true;
    if (params.get('mock') === '1') {
      var m = document.createElement('script');
      m.src = 'dev/mock-kakao.js';
      m.onload = function () { S.mock = true; kakao.maps.load(function () { try { initMap(); } catch (e) { sdkFail(e.message); } }); };
      m.onerror = function () { sdkFail('모의 지도를 불러오지 못했습니다.'); };
      document.head.appendChild(m);
      return;
    }
    var s = document.createElement('script');
    s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(key) + '&autoload=false&libraries=services,clusterer';
    s.onload = function () {
      if (!window.kakao || !kakao.maps) { sdkFail('키를 확인해 주세요. (SDK 응답 없음)'); return; }
      kakao.maps.load(function () {
        try { initMap(); } catch (e) { sdkFail('지도 초기화 실패: ' + e.message); }
      });
    };
    s.onerror = function () {
      sdkFail('키가 올바르지 않거나, 이 사이트 도메인이 카카오에 등록되지 않았습니다. (Web 플랫폼에 https://acesond.github.io 등록)');
    };
    document.head.appendChild(s);
    setTimeout(function () { if (!S.ready) sdkFail('카카오맵이 응답하지 않습니다. 키와 도메인 등록을 확인해 주세요.'); }, 9000);
  }

  function bindKeyModal() {
    $('#fbKey').addEventListener('click', function () { openModal({}); });
    $('#keyBtn').addEventListener('click', function () { openModal({ title: '카카오 JavaScript 키 바꾸기' }); });
    $('#mClose').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', function (e) { if (e.target === $('#modal')) closeModal(); });
    $('#keySave').addEventListener('click', saveKey);
    $('#keyInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') saveKey(); });
    function saveKey() {
      var v = $('#keyInput').value.trim().replace(/\s/g, '');
      if (v.length < 20) {
        $('#mErr').textContent = 'JavaScript 키가 너무 짧습니다. 앱 키 화면의 32자리 키를 붙여넣어 주세요.';
        $('#mErr').classList.add('on'); return;
      }
      try { localStorage.setItem('kakao_js_key', v); } catch (e) {}
      var u = new URL(location.href);
      u.searchParams.delete('key');
      u.searchParams.set('k', String(Date.now()));   // 캐시 무시하고 새로 열기
      location.href = u.toString();
    }
  }

  /* ═══════════════ 8. 이벤트 묶기 ═══════════════ */
  function bindUI() {
    $('#satBtn').addEventListener('click', function () {
      if (!S.map) { toast('키를 넣으면 위성 지도가 열립니다'); return; }
      S.sat = !S.sat;
      S.map.setMapTypeId(S.sat ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP);
      this.classList.toggle('on', S.sat);
      this.querySelector('.lbl').textContent = S.sat ? '일반' : '위성';
      this.setAttribute('aria-pressed', String(S.sat));
    });
    $('#zin').addEventListener('click', function () { if (S.map) S.map.setLevel(S.map.getLevel() - 1, { animate: true }); });
    $('#zout').addEventListener('click', function () { if (S.map) S.map.setLevel(S.map.getLevel() + 1, { animate: true }); });
    $('#zhome').addEventListener('click', function () { S.district = 'all'; S.dong = 'all'; updateChips(); closeCard(); goHome(); renderPins(); });
    $('#scrim').addEventListener('click', closeCard);
    $('#filterBtn').addEventListener('click', toggleFilters);
    $('#fsum').addEventListener('click', function () { setFolded(false); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSearch(); closeCard(); closeModal(); }
      var ae = document.activeElement;
      var typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
      if (e.key === '/' && !typing && !$('#modal').classList.contains('on')) { e.preventDefault(); if (S.folded) setFolded(false); $('#q').focus(); }
    });

    // 카드를 아래로 끌어 닫기
    var sheet = $('#sheet'), grab = $('#grab'), startY = null, dy = 0;
    function down(y) { startY = y; dy = 0; sheet.classList.add('drag'); }
    function move(y, ev) {
      if (startY == null) return;
      dy = Math.max(0, y - startY);
      sheet.style.transform = 'translateY(' + dy + 'px)';
      if (ev) ev.preventDefault();
    }
    function up() {
      if (startY == null) return;
      sheet.classList.remove('drag');
      sheet.style.transform = '';
      if (dy > 90) closeCard();
      startY = null; dy = 0;
    }
    grab.addEventListener('pointerdown', function (e) { down(e.clientY); grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointermove', function (e) { move(e.clientY, e); });
    grab.addEventListener('pointerup', up);
    grab.addEventListener('pointercancel', up);

    var rz;
    window.addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () { if (S.map) { try { S.map.relayout(); } catch (e) {} renderPins(); } }, 160);
    });

    // 핀 클릭이 지도 클릭으로 새지 않게
    $('#map').addEventListener('click', function () { closeSearch(); });
  }

  /* ═══════════════ 9. 지역 탭(대구 / 부산) ═══════════════ */
  function setRegionTabUI(region) {
    document.querySelectorAll('#regionTabs .rtab').forEach(function (b) {
      var on = b.dataset.region === region;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  // 범례 — 대구는 유형 색(역세권·일반·단지내), 부산은 노선 색
  function renderLegend() {
    var lg = $('#legend'); if (!lg) return;
    if (isBusan()) {
      lg.innerHTML = (META.lines || []).filter(function (l) { return l.n; }).map(function (l) {
        return '<span><i style="--c:' + esc(l.color) + '"></i>' + esc(l.name) + '</span>';
      }).join('');
    } else {
      lg.innerHTML = '<span><i style="--c:var(--rail)"></i>역세권</span>' +
        '<span><i style="--c:var(--gen)"></i>일반</span>' +
        '<span><i style="--c:var(--apt)"></i>단지내</span>';
    }
  }

  function setRegionChrome() {
    var def = regionDef();
    var kick = $('#kickTxt'); if (kick) kick.textContent = def.kicker;
    var q = $('#q'); if (q) q.placeholder = def.qPlaceholder;
    var zh = $('#zhome'); if (zh) { zh.title = def.homeTitle; zh.setAttribute('aria-label', def.homeTitle + ' 보기'); }
    document.body.setAttribute('data-region', S.region);
    setRegionTabUI(S.region);
    renderLegend();
  }

  // 탭 클릭: 필터·카드·검색을 초기화하고 그 지역 전체가 보이게 중심·줌을 옮긴다
  function switchRegion(region) {
    if (!region || region === S.region) return;
    var def = REGION_DEFS[region];
    if (!def || !(def.data && (def.data.items || []).length)) { toast((def ? def.name : '') + ' 자료가 아직 없습니다'); return; }
    if (S.busy) return;
    if (S.trav && S.trav.raf) { cancelAnimationFrame(S.trav.raf); }
    S.trav = null; S.busy = false;
    $('#travPill').classList.remove('on');
    closeCard();
    S.region = region;
    S.district = 'all'; S.dong = 'all'; S.type = 'all'; S.q = ''; S.sel = null; S.pos = null;
    var q = $('#q'); if (q) q.value = '';
    closeSearch();
    applyRegionData(region);
    setRegionChrome();
    renderChips();
    syncHead();
    updateChips();
    renderPins();
    if (S.map) { goHome(); renderPins(); }     // 대구↔부산 영역으로 자동 복귀
    writeUrl(null);
    toast(def.name + ' 상가시세 지도 — ' + (META.total || ITEMS.length) + '곳');
  }

  function bindRegionTabs() {
    var nav = $('#regionTabs'); if (!nav) return;
    nav.addEventListener('click', function (e) {
      var b = e.target.closest('.rtab'); if (!b) return;
      switchRegion(b.dataset.region);
    });
  }

  /* ═══════════════ 10. 시작 ═══════════════ */
  // 제목·소개 문구의 건수를 데이터에서 다시 계산한다(동기화로 건수가 늘어도 어긋나지 않게)
  function syncHead() {
    var n = META.total || ITEMS.length;
    var fb = $('#fbLead'), ml = $('#mLead');
    var d = document.querySelector('meta[name="description"]');
    var og = document.querySelector('meta[property="og:description"]');
    var ogt = document.querySelector('meta[property="og:title"]');
    if (isBusan()) {
      document.title = '부산 상가시세 지도 · ' + n + '곳';
      if (ogt) ogt.setAttribute('content', '부산 상가시세 지도');
      if (d) d.setAttribute('content', '부산 ' + n + '개 상권·역세권·단지내상가의 1층 월세·매매·배후세대·수익률을 카카오맵에서 확인하세요.');
      if (og) og.setAttribute('content', n + '개 부산 상권의 1층 월세·매매·판정을 카카오맵 위에서.');
      if (fb) fb.innerHTML = n + '개 부산 상권 핀과 이동 연출은 이미 준비되어 있어요.<br>무료 <b>JavaScript 키</b>만 넣어 주세요.';
      if (ml) ml.textContent = '카카오맵 정식 타일로 ' + n + '개 부산 상권을 보려면 무료 키 하나가 필요합니다. 5분이면 발급됩니다.';
      return;
    }
    var byName = {};
    (META.districts || []).forEach(function (d) { byName[d.name] = d.n || 0; });
    var gs = byName['경산시'] || 0, daegu = n - gs;
    document.title = '대구 상가시세 지도 · ' + n + '곳';
    if (ogt) ogt.setAttribute('content', '대구 상가시세 지도');
    if (d) d.setAttribute('content', '대구 ' + daegu + ' · 경산 ' + gs + ', ' + n +
      '개 상권·역세권·단지내상가의 1층 월세·매매·배후세대·수익률을 카카오맵에서 확인하세요.');
    if (og) og.setAttribute('content', n + '개 상권의 1층 월세·매매·판정을 카카오맵 위에서.');
    if (fb) fb.innerHTML = n + '개 상권 핀과 이동 연출은 이미 준비되어 있어요.<br>무료 <b>JavaScript 키</b>만 넣어 주세요.';
    if (ml) ml.textContent = '카카오맵 정식 타일로 ' + n + '개 상권을 보려면 무료 키 하나가 필요합니다. 5분이면 발급됩니다.';
  }

  function start() {
    var rp = String(params.get('region') || params.get('r') || '').toLowerCase();
    S.region = (rp === 'busan' || rp === '부산') ? 'busan' : 'daegu';
    applyRegionData(S.region);
    setRegionChrome();
    buildChips();
    bindRegionTabs();
    bindSearch();
    bindUI();
    bindKeyModal();
    syncHead();
    updateChips();
    bootMap();
  }

  // 테스트·디버그용
  window.__app = {
    state: function () { return { region: S.region, district: S.district, dong: S.dong, type: S.type, q: S.q, folded: S.folded, sel: S.sel && S.sel.k, busy: S.busy, mock: S.mock, ready: S.ready, sat: S.sat, level: S.map ? S.map.getLevel() : null }; },
    total: function () { return ITEMS.length; },
    visible: function () { return visibleItems().length; },
    pinStats: function () {
      var pins = document.querySelectorAll('.pinwrap').length;
      var clusters = document.querySelectorAll('.cl').length;
      var sum = pins;
      document.querySelectorAll('.cl b').forEach(function (b) { sum += parseInt(b.textContent, 10) || 0; });
      return { pins: pins, clusters: clusters, countSum: sum };
    },
    modeFor: modeFor,
    choose: function (k) { var it = IDX[k]; if (it) choose(it); },
    open: function (k) { var it = IDX[k]; if (it) openCard(it); },
    district: setDistrict,
    dong: setDong,
    dongs: function () { return dongStats(); },
    fold: setFolded,
    type: setType,
    keyModal: openModal,
    focus: function (k) { var it = IDX[k]; if (it) focusItem(it); },
    region: function (r) { switchRegion(r); },
    center: function () { if (!S.map) return null; var c = S.map.getCenter(); return { lat: c.getLat(), lon: c.getLng(), level: S.map.getLevel() }; },
    meta: function () { return META; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
