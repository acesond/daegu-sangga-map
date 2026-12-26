/* ══════════════════════════════════════════════════════════════════
   개발용 모의 kakao.maps (실제 카카오 키 없이 화면·동작 검증)
   - app.js 가 쓰는 API만 흉내 냅니다: Map, LatLng, LatLngBounds,
     CustomOverlay, Polyline, MapTypeId, event, maps.load
   - 실제 타일이 아니라 격자로 그린 미리보기 지도입니다.
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.kakao && window.kakao.maps && window.kakao.maps.__real) return;

  var LABELS = [
    { n: '대구', lat: 35.872, lon: 128.598, s: 30 },
    { n: '수성구', lat: 35.845, lon: 128.63, s: 15 },
    { n: '달서구', lat: 35.828, lon: 128.532, s: 15 },
    { n: '달성군', lat: 35.745, lon: 128.43, s: 15 },
    { n: '북구', lat: 35.925, lon: 128.578, s: 15 },
    { n: '동구', lat: 35.888, lon: 128.665, s: 15 },
    { n: '중구', lat: 35.869, lon: 128.606, s: 13 },
    { n: '남구', lat: 35.838, lon: 128.58, s: 13 },
    { n: '서구', lat: 35.872, lon: 128.56, s: 13 },
    { n: '경산시', lat: 35.825, lon: 128.74, s: 15 },
    { n: '군위군', lat: 36.24, lon: 128.57, s: 15 },
    // 부산 (부산 탭용 미리보기 라벨)
    { n: '부산', lat: 35.17, lon: 129.07, s: 24 },
    { n: '해운대구', lat: 35.163, lon: 129.16, s: 15 },
    { n: '부산진구', lat: 35.16, lon: 129.055, s: 15 },
    { n: '사하구', lat: 35.08, lon: 128.97, s: 15 },
    { n: '북구', lat: 35.22, lon: 129.02, s: 15 },
    { n: '수영구', lat: 35.15, lon: 129.11, s: 15 },
    { n: '동래구', lat: 35.20, lon: 129.08, s: 14 },
    { n: '연제구', lat: 35.19, lon: 129.07, s: 14 },
    { n: '금정구', lat: 35.24, lon: 129.09, s: 14 },
    { n: '기장군', lat: 35.24, lon: 129.21, s: 15 },
    { n: '강서구', lat: 35.17, lon: 128.95, s: 14 },
    { n: '남구', lat: 35.13, lon: 129.08, s: 14 },
    { n: '사상구', lat: 35.16, lon: 128.99, s: 14 },
    { n: '동구', lat: 35.13, lon: 129.05, s: 13 },
    { n: '중구', lat: 35.10, lon: 129.03, s: 13 },
    { n: '서구', lat: 35.10, lon: 128.99, s: 13 },
    { n: '영도구', lat: 35.07, lon: 129.07, s: 13 }
  ];
  var RIVERS = [[[35.96, 128.36], [35.90, 128.44], [35.855, 128.49], [35.80, 128.53], [35.74, 128.55]],
                [[35.23, 128.92], [35.18, 128.94], [35.12, 128.96], [35.07, 128.985], [35.03, 129.01]],
                [[35.16, 129.10], [35.14, 129.12], [35.12, 129.15]]];
  var ARTERIAL = [
    [[35.79, 128.47], [35.85, 128.56], [35.88, 128.62], [35.90, 128.70], [35.92, 128.78]],
    [[35.94, 128.52], [35.88, 128.57], [35.84, 128.61], [35.78, 128.64]],
    [[35.82, 128.40], [35.85, 128.52], [35.86, 128.60], [35.87, 128.68]]
  ];

  function LatLng(lat, lng) { this._lat = +lat; this._lng = +lng; }
  LatLng.prototype.getLat = function () { return this._lat; };
  LatLng.prototype.getLng = function () { return this._lng; };

  function LatLngBounds(sw, ne) {
    this._s = sw ? { lat: sw.getLat(), lng: sw.getLng() } : null;
    this._n = ne ? { lat: ne.getLat(), lng: ne.getLng() } : null;
    if (this._s && this._n) this._fix();
  }
  LatLngBounds.prototype.extend = function (ll) {
    var la = ll.getLat(), lo = ll.getLng();
    if (!this._s) { this._s = { lat: la, lng: lo }; this._n = { lat: la, lng: lo }; return this; }
    this._s.lat = Math.min(this._s.lat, la); this._s.lng = Math.min(this._s.lng, lo);
    this._n.lat = Math.max(this._n.lat, la); this._n.lng = Math.max(this._n.lng, lo);
    return this;
  };
  LatLngBounds.prototype._fix = function () {
    var s = { lat: Math.min(this._s.lat, this._n.lat), lng: Math.min(this._s.lng, this._n.lng) };
    var n = { lat: Math.max(this._s.lat, this._n.lat), lng: Math.max(this._s.lng, this._n.lng) };
    this._s = s; this._n = n;
  };
  LatLngBounds.prototype.getSouthWest = function () { return new LatLng(this._s.lat, this._s.lng); };
  LatLngBounds.prototype.getNorthEast = function () { return new LatLng(this._n.lat, this._n.lng); };
  LatLngBounds.prototype.isEmpty = function () { return !this._s; };
  LatLngBounds.prototype.contain = function (ll) {
    return this._s && ll.getLat() >= this._s.lat && ll.getLat() <= this._n.lat &&
      ll.getLng() >= this._s.lng && ll.getLng() <= this._n.lng;
  };

  var listeners = [];
  function addListener(target, type, fn) { listeners.push({ t: target, ty: type, fn: fn }); }
  function fire(target, type, data) {
    listeners.forEach(function (l) { if (l.t === target && l.ty === type) l.fn(data); });
  }

  function CustomOverlay(o) {
    this.o = o; this.el = o.content; this.map = null;
    if (this.el && this.el.style) { this.el.style.position = 'absolute'; }
  }
  CustomOverlay.prototype.setMap = function (m) {
    if (m === this.map) return;
    if (this.map) this.map._removeOverlay(this);
    this.map = m || null;
    if (m) m._addOverlay(this);
  };
  CustomOverlay.prototype.setPosition = function (ll) { this.o.position = ll; this.place(); };
  CustomOverlay.prototype.getPosition = function () { return this.o.position; };
  CustomOverlay.prototype.setContent = function (c) { this.o.content = c; };
  CustomOverlay.prototype.setZIndex = function (z) { this.o.zIndex = z; if (this.el) this.el.style.zIndex = z; };
  CustomOverlay.prototype.place = function () {
    if (!this.map || !this.el) return;
    var p = this.map._px(this.o.position);
    var xa = this.o.xAnchor == null ? 0.5 : this.o.xAnchor;
    var ya = this.o.yAnchor == null ? 0.5 : this.o.yAnchor;
    var w = this.el.offsetWidth || 0, h = this.el.offsetHeight || 0;
    this.el.style.left = (p.x - xa * w) + 'px';
    this.el.style.top = (p.y - ya * h) + 'px';
    this.el.style.zIndex = this.o.zIndex || 1;
  };

  function Polyline(o) {
    this.o = o; this.map = null; this.svg = null; this.path = null;
    if (!this.o.path) this.o.path = [];
  }
  Polyline.prototype.setMap = function (m) {
    if (!m) {
      if (this.svg && this.svg.parentNode) this.svg.parentNode.removeChild(this.svg);
      this.svg = null; this.map = null; return;
    }
    this.map = m;
    var ns = 'http://www.w3.org/2000/svg';
    this.svg = document.createElementNS(ns, 'svg');
    this.svg.setAttribute('width', '100%'); this.svg.setAttribute('height', '100%');
    this.svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;overflow:visible;z-index:40';
    this.pathEl = document.createElementNS(ns, 'path');
    this.pathEl.setAttribute('fill', 'none');
    this.pathEl.setAttribute('stroke', this.o.strokeColor || '#333');
    this.pathEl.setAttribute('stroke-width', this.o.strokeWeight || 3);
    this.pathEl.setAttribute('stroke-opacity', this.o.strokeOpacity == null ? 1 : this.o.strokeOpacity);
    this.pathEl.setAttribute('stroke-linecap', 'round');
    this.pathEl.setAttribute('stroke-linejoin', 'round');
    if (this.o.strokeStyle === 'shortdash') this.pathEl.setAttribute('stroke-dasharray', '6 7');
    this.svg.appendChild(this.pathEl);
    m.layer.appendChild(this.svg);
    this.draw();
  };
  Polyline.prototype.setPath = function (p) { this.o.path = p; this.draw(); };
  Polyline.prototype.getPath = function () { return this.o.path; };
  Polyline.prototype.draw = function () {
    if (!this.map || !this.pathEl) return;
    var pts = this.o.path || [];
    var d = pts.map(function (ll, i) {
      var p = this.map._px(ll);
      return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
    }, this).join(' ');
    this.pathEl.setAttribute('d', d);
  };

  function Map(el, opts) {
    opts = opts || {};
    this.el = el;
    this.w = el.clientWidth || 390; this.h = el.clientHeight || 600;
    var c = opts.center || new LatLng(35.855, 128.61);
    this.cx = c.getLng(); this.cy = c.getLat();
    this.level = opts.level || 8;
    this.type = 'roadmap';
    this.overlays = [];

    el.innerHTML = '';
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.style.overflow = 'hidden';

    var cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    el.appendChild(cv);
    this.canvas = cv;

    var layer = document.createElement('div');
    layer.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    this.layer = layer;
    el.appendChild(layer);

    var badge = document.createElement('div');
    badge.textContent = '미리보기 지도 · 실제 카카오맵 아님';
    badge.style.cssText = 'position:absolute;left:8px;bottom:56px;z-index:70;background:rgba(23,33,31,.72);color:#fff;' +
      'font:600 10px/1 -apple-system,sans-serif;padding:5px 8px;border-radius:6px;letter-spacing:-.01em;pointer-events:none';
    el.appendChild(badge);

    this.draw();
    var self = this;
    window.addEventListener('resize', function () { self.relayout(); });
  }
  Map.prototype._k = function () { return (this.h / 0.34) * Math.pow(2, 8 - this.level); };
  Map.prototype._px = function (ll) {
    var K = this._k();
    return {
      x: this.w / 2 + (ll.getLng() - this.cx) * K * 0.81,
      y: this.h / 2 - (ll.getLat() - this.cy) * K
    };
  };
  Map.prototype._in = function (ll) {
    var p = this._px(ll);
    return p.x > -140 && p.x < this.w + 140 && p.y > -140 && p.y < this.h + 160;
  };
  Map.prototype.draw = function () {
    var cv = this.canvas, dpr = window.devicePixelRatio || 1;
    this.w = this.el.clientWidth || this.w; this.h = this.el.clientHeight || this.h;
    cv.width = Math.round(this.w * dpr); cv.height = Math.round(this.h * dpr);
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var sat = this.type !== 'roadmap';
    g.fillStyle = sat ? '#3C4537' : '#EAE4D3';
    g.fillRect(0, 0, this.w, this.h);

    var K = this._k(), mpp = 111320 / K;

    // 격자(도로망 느낌)
    var size = [50, 100, 200, 500, 1000, 2000, 5000, 10000].filter(function (s) { return s / mpp > 62; })[0] || 20000;
    var dLat = size / 111320, dLon = size / (111320 * 0.81);
    var lat0 = Math.floor((this.cy - (this.h / 2) / K) / dLat) * dLat;
    var lon0 = Math.floor((this.cx - (this.w / 2) / (K * 0.81)) / dLon) * dLon;
    // 시가지 음영(대구·부산 도심)
    [[35.872, 128.60], [35.17, 129.07]].forEach(function (c0) {
      var cc = this._px(new LatLng(c0[0], c0[1]));
      if (cc.x < -200 || cc.x > this.w + 200 || cc.y < -200 || cc.y > this.h + 200) return;
      var rad = Math.max(40, K * 0.075);
      var grd = g.createRadialGradient(cc.x, cc.y, rad * 0.15, cc.x, cc.y, rad);
      grd.addColorStop(0, sat ? 'rgba(255,240,200,.10)' : 'rgba(196,182,148,.34)');
      grd.addColorStop(1, sat ? 'rgba(255,240,200,0)' : 'rgba(196,182,148,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, this.w, this.h);
    }, this);

    g.strokeStyle = sat ? 'rgba(255,255,255,.10)' : 'rgba(120,108,80,.16)';
    g.lineWidth = 1;
    for (var la = lat0; la < this.cy + (this.h / 2) / K + dLat; la += dLat) {
      var y = this.h / 2 - (la - this.cy) * K;
      g.beginPath(); g.moveTo(0, y); g.lineTo(this.w, y); g.stroke();
    }
    for (var lo = lon0; lo < this.cx + (this.w / 2) / (K * 0.81) + dLon; lo += dLon) {
      var x = this.w / 2 + (lo - this.cx) * K * 0.81;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, this.h); g.stroke();
    }

    // 잔도로(격자의 1/3 간격)
    if (this.level <= 9) {
      var dLat2 = dLat / 3, dLon2 = dLon / 3;
      g.strokeStyle = sat ? 'rgba(255,255,255,.05)' : 'rgba(120,108,80,.075)';
      for (var la2 = lat0; la2 < this.cy + (this.h / 2) / K + dLat; la2 += dLat2) {
        var y2 = this.h / 2 - (la2 - this.cy) * K;
        g.beginPath(); g.moveTo(0, y2); g.lineTo(this.w, y2); g.stroke();
      }
      for (var lo2 = lon0; lo2 < this.cx + (this.w / 2) / (K * 0.81) + dLon; lo2 += dLon2) {
        var x2 = this.w / 2 + (lo2 - this.cx) * K * 0.81;
        g.beginPath(); g.moveTo(x2, 0); g.lineTo(x2, this.h); g.stroke();
      }
    }

    // 강
    g.strokeStyle = sat ? 'rgba(90,120,140,.55)' : 'rgba(150,178,190,.55)';
    g.lineWidth = Math.max(4, 26 / Math.pow(2, Math.max(0, this.level - 6)));
    RIVERS.forEach(function (line) {
      g.beginPath();
      line.forEach(function (pt, i) {
        var p = this._px(new LatLng(pt[0], pt[1]));
        i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y);
      }, this);
      g.stroke();
    }, this);

    // 간선도로
    g.strokeStyle = sat ? 'rgba(255,255,255,.18)' : '#FFFCF2';
    g.lineWidth = Math.max(2, 13 / Math.pow(2, Math.max(0, this.level - 7)));
    ARTERIAL.forEach(function (line) {
      g.beginPath();
      line.forEach(function (pt, i) {
        var p = this._px(new LatLng(pt[0], pt[1]));
        i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y);
      }, this);
      g.stroke();
    }, this);

    // 구·시 이름
    if (this.level <= 10) {
      var self = this;
      LABELS.forEach(function (L) {
        var p = self._px(new LatLng(L.lat, L.lon));
        if (p.x < -60 || p.x > self.w + 60 || p.y < -40 || p.y > self.h + 40) return;
        var size2 = Math.max(10, Math.min(21, L.s * Math.pow(2, (9 - self.level) * 0.55) * 0.55));
        g.font = '700 ' + size2.toFixed(0) + 'px -apple-system,"Apple SD Gothic Neo",sans-serif';
        g.fillStyle = sat ? 'rgba(255,255,255,.62)' : 'rgba(80,74,58,.52)';
        g.textAlign = 'center';
        g.fillText(L.n, p.x, p.y);
      });
    }

    this.overlays.forEach(function (o) { o.place(); });
    if (this._lines) this._lines.forEach(function (l) { l.draw(); });
  };
  Map.prototype._idle = function () {
    var self = this;
    clearTimeout(this._idleT);
    this._idleT = setTimeout(function () { fire(self, 'idle'); }, 40);
  };
  Map.prototype._addOverlay = function (ov) {
    this.overlays.push(ov);
    if (ov.el) { ov.el.style.position = 'absolute'; this.layer.appendChild(ov.el); ov.place(); }
  };
  Map.prototype._removeOverlay = function (ov) {
    var i = this.overlays.indexOf(ov);
    if (i >= 0) this.overlays.splice(i, 1);
    if (ov.el && ov.el.parentNode) ov.el.parentNode.removeChild(ov.el);
  };
  Map.prototype.setCenter = function (ll) {
    if (ll instanceof LatLng) { this.cx = ll.getLng(); this.cy = ll.getLat(); }
    else if (ll && ll.getLat) { this.cx = ll.getLng(); this.cy = ll.getLat(); }
    this.draw(); this._idle();
  };
  Map.prototype.getCenter = function () { return new LatLng(this.cy, this.cx); };
  Map.prototype.panTo = function (ll) {
    var self = this, sx = this.cx, sy = this.cy, tx = ll.getLng(), ty = ll.getLat(), t0 = performance.now();
    var step = function (now) {
      var k = Math.min(1, (now - t0) / 240), e = 1 - Math.pow(1 - k, 3);
      self.cx = sx + (tx - sx) * e; self.cy = sy + (ty - sy) * e;
      self.draw();
      if (k < 1) requestAnimationFrame(step); else self._idle();
    };
    requestAnimationFrame(step);
  };
  Map.prototype.panBy = function (dx, dy) {
    var K = this._k();
    this.cx -= dx / (K * 0.81);
    this.cy += dy / K;
    this.draw(); this._idle();
  };
  Map.prototype.setLevel = function (lv, opt) {
    var old = this.level;
    this.level = Math.max(1, Math.min(14, lv));
    this.draw();
    if (old !== this.level) fire(this, 'zoom_changed');
    this._idle();
  };
  Map.prototype.getLevel = function () { return this.level; };
  Map.prototype.setMapTypeId = function (t) { this.type = t; this.draw(); };
  Map.prototype.getMapTypeId = function () { return this.type; };
  Map.prototype.setBounds = function (b, pt, pr, pb, pl) {
    pt = pt || 0; pr = pr || 0; pb = pb || 0; pl = pl || 0;
    var sw = b.getSouthWest(), ne = b.getNorthEast();
    var dLat = Math.max(0.0008, ne.getLat() - sw.getLat());
    var dLon = Math.max(0.0008, ne.getLng() - sw.getLng());
    var availH = Math.max(140, this.h - pt - pb), availW = Math.max(140, this.w - pl - pr);
    var K = Math.min(availH / dLat, availW / (dLon * 0.81));
    var base = this.h / 0.34;
    var lv = 8 - Math.log2(Math.max(1e-6, K / base));
    this.level = Math.max(1, Math.min(14, Math.round(lv)));
    this.cx = (sw.getLng() + ne.getLng()) / 2;
    this.cy = (sw.getLat() + ne.getLat()) / 2;
    this.draw(); fire(this, 'zoom_changed'); this._idle();
  };
  Map.prototype.getBounds = function () {
    var K = this._k();
    var dLat = (this.h / 2) / K, dLon = (this.w / 2) / (K * 0.81);
    return new LatLngBounds(new LatLng(this.cy - dLat, this.cx - dLon), new LatLng(this.cy + dLat, this.cx + dLon));
  };
  Map.prototype.getProjection = function () {
    var self = this;
    return { containerPointFromCoords: function (ll) { return self._px(ll); } };
  };
  Map.prototype.relayout = function () { this.draw(); };

  window.kakao = window.kakao || {};
  window.kakao.maps = {
    __real: false,
    load: function (cb) { setTimeout(cb, 20); },
    Map: Map,
    LatLng: LatLng,
    LatLngBounds: LatLngBounds,
    CustomOverlay: CustomOverlay,
    Polyline: Polyline,
    MapTypeId: { ROADMAP: 'roadmap', SATELLITE: 'satellite', HYBRID: 'hybrid' },
    event: { addListener: addListener, removeListener: function () {} }
  };
})();
