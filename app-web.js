/* ══════════════════════════════════════════════════════════════════════
   90바이크 쇼룸 — 웹(GitHub Pages) 버전 데이터층
   - 백엔드(app.py) 대신 브라우저에서 Supabase REST API 를 직접 부른다.
   - 페이지가 쓰는 `fetch("api/...")` 주소를 그대로 가로채서 Supabase 로 옮겨 준다.
     (화면 코드는 미니앱과 같은 것을 그대로 쓴다)
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var SUPA = 'https://sluupjpyaacppgukrkpu.supabase.co';
  var SBKEY = 'sb_publishable_EVuI8Kmhkp7h9r32se4mgw_QvN_7_hv';
  var SHOP_ID = '90bike';
  var SECRET_MASK = '🔒 비밀 댓글입니다. (사장님만 확인)';
  var EDIT_PIN_MISSING = '작성할 때 비밀번호를 넣은 댓글만 수정·삭제할 수 있습니다.';
  var PIN_LOCK_FAILS = 5;
  var PIN_LOCK_MS = 60000;

  /* ─────────────── 공통 유틸 ─────────────── */
  function kst(value) {
    if (!value) return '';
    var t = Date.parse(value);
    if (isNaN(t)) return String(value).slice(0, 16).replace('T', ' ');
    var d = new Date(t + 9 * 3600 * 1000);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' +
      p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }

  function priceText(price) {
    var n = Number(price);
    if (!isFinite(n) || n <= 0) return '-';
    if (n >= 10000) {
      var eok = Math.floor(n / 10000), rest = n % 10000;
      return rest ? eok.toLocaleString() + '억 ' + rest.toLocaleString() + '만원' : eok.toLocaleString() + '억원';
    }
    return n.toLocaleString() + '만원';
  }

  function maskPhone(value) {
    var digits = String(value || '').replace(/\D/g, '');
    if (digits.length < 9) return '***';
    return digits.slice(0, 3) + '-****-****';
  }

  function showPhone(value) {
    var d = String(value || '').replace(/\D/g, '');
    if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return d;
  }

  /* ─────────────── Supabase REST ─────────────── */
  function sb(path, opts) {
    opts = opts || {};
    var headers = Object.assign({
      apikey: SBKEY,
      Authorization: 'Bearer ' + SBKEY,
      'Content-Type': 'application/json'
    }, opts.headers || {});
    var init = { method: opts.method || 'GET', headers: headers };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    return fetch(SUPA + '/rest/v1/' + path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var err = new Error((data && (data.message || data.hint || data.details)) || ('HTTP ' + res.status));
          err.status = res.status;
          err.code = data && data.code;
          err.detail = data;
          throw err;
        }
        return data;
      });
    });
  }

  var PREFER = { Prefer: 'return=representation' };

  /* ─────────────── 매물 ─────────────── */
  var BIKE_COLS = 'id,sale_type,brand,model,year,cc,mileage,price,doc_status,status,memo,is_sample,photo_data,bumped_at,created_at';

  function parsePhotos(raw) {
    var s = String(raw == null ? '' : raw);
    if (s.charAt(0) === '[') {
      try {
        var arr = JSON.parse(s);
        return Array.isArray(arr) ? arr.filter(function (x) { return !!x; }) : [];
      } catch (e) { return []; }
    }
    return s ? [s] : [];
  }

  function shapeBike(row) {
    var photos = parsePhotos(row.photo_data);
    return {
      id: row.id,
      sale_type: row.sale_type || '중고',
      brand: row.brand || '',
      model: row.model || '',
      year: row.year,
      cc: row.cc,
      mileage: row.mileage,
      price: row.price,
      price_text: priceText(row.price),
      doc_status: row.doc_status || '',
      status: row.status || '판매중',
      memo: row.memo || '',
      is_sample: !!row.is_sample,
      photo_files: photos,
      photo_data: photos,
      photo_count: photos.length,
      bumped_at: kst(row.bumped_at),
      created_at: kst(row.created_at)
    };
  }

  function loadBikes() {
    return sb('shop_bikes?select=' + BIKE_COLS + '&shop_id=eq.' + SHOP_ID +
      '&order=bumped_at.desc,id.desc&limit=60')
      .then(function (rows) { return (rows || []).map(shapeBike); });
  }

  /* ─────────────── 댓글(공개) ─────────────── */
  function shapePublicInquiry(row, masked) {
    var secret = !!row.is_secret;
    /* 수리·견적 문의는 공개 화면에 내용을 내보내지 않는다 */
    var repair = String(row.content || '').indexOf('[REPAIR]') === 0;
    var locked = masked || secret || repair;
    return {
      id: row.id,
      bike_id: row.bike_id,
      bike_title: row.bike_title || '매물 전체 문의',
      writer: row.writer || row.writer_name || '방문자',
      is_secret: secret,
      content: locked ? SECRET_MASK : String(row.content || ''),
      reply_text: locked ? '' : String(row.reply_text || ''),
      replied_at: (locked || !row.reply_text) ? '' : kst(row.replied_at),
      created_at: kst(row.created_at)
    };
  }

  /* 보안 뷰(public_shop_inquiries)가 있으면 그걸로, 없으면 테이블에서 공개분만 읽는다 */
  function loadInquiriesPublic() {
    return sb('public_shop_inquiries?select=id,bike_id,bike_title,writer,is_secret,content,reply_text,replied_at,created_at' +
      '&shop_id=eq.' + SHOP_ID + '&order=created_at.desc&limit=60')
      .then(function (rows) {
        /* 공개 뷰는 비밀 댓글 본문을 이미 가려서 준다. 전부 잠그면 일반 댓글까지 비밀로 보인다. */
        return (rows || []).map(function (r) { return shapePublicInquiry(r); });
      })
      .catch(function () {
        var open = sb('shop_inquiries?select=id,bike_id,bike_title,writer_name,is_secret,content,reply_text,replied_at,created_at' +
          '&shop_id=eq.' + SHOP_ID + '&is_secret=eq.false&order=created_at.desc&limit=60');
        var locked = sb('shop_inquiries?select=id,bike_id,bike_title,writer_name,is_secret,created_at' +
          '&shop_id=eq.' + SHOP_ID + '&is_secret=eq.true&order=created_at.desc&limit=60');
        return Promise.all([open.catch(function () { return []; }), locked.catch(function () { return []; })])
          .then(function (both) {
            var merged = [].concat(
              (both[0] || []).map(function (r) { return shapePublicInquiry(r); }),
              (both[1] || []).map(function (r) { return shapePublicInquiry(r); })
            );
            merged.sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
            return merged.slice(0, 60);
          });
      });
  }

  function loadShop() {
    return Promise.all([loadBikes(), loadInquiriesPublic()]).then(function (both) {
      return { shop_id: SHOP_ID, live: true, bikes: both[0] || [], inquiries: both[1] || [] };
    });
  }

  /* ─────────────── 사장님 인증(5회/60초 잠금) ─────────────── */
  var PIN = { fails: 0, until: 0, ok: '', at: 0 };

  function pinLockLeft() {
    return PIN.until ? Math.max(0, Math.ceil((PIN.until - Date.now()) / 1000)) : 0;
  }

  function pinError(message, status, retry) {
    return reply(status || 400, { error: message, retry_after: retry || 0 });
  }

  function rpcPinOk(pin) {
    return sb('rpc/shop_pin_ok', { method: 'POST', body: { p_pin: pin } })
      .then(function (v) {
        if (typeof v === 'boolean') return v;
        if (Array.isArray(v)) return !!v[0];
        return !!(v && (v.ok === true || v.shop_pin_ok === true));
      });
  }

  function tablePin() {
    return sb('shop_settings?select=pin_code&shop_id=eq.' + SHOP_ID + '&limit=1')
      .then(function (rows) { return rows && rows[0] ? String(rows[0].pin_code || '') : ''; });
  }

  function verifyPin(pin) {
    pin = String(pin || '').trim();
    if (!pin) return Promise.resolve({ ok: false, status: 401, error: '사장님 비밀번호가 필요합니다.' });
    if (PIN.ok && PIN.ok === pin && Date.now() - PIN.at < 5 * 60 * 1000) {
      return Promise.resolve({ ok: true });
    }
    if (pinLockLeft() > 0) {
      return Promise.resolve({ ok: false, status: 429, retry: pinLockLeft(), error: '비밀번호를 5번 틀렸습니다. ' + pinLockLeft() + '초 뒤에 다시 시도해 주세요.' });
    }
    return rpcPinOk(pin).catch(function () {
      return tablePin().then(function (stored) { return !!stored && stored === pin; });
    }).then(function (good) {
      if (good) {
        PIN.fails = 0; PIN.until = 0; PIN.ok = pin; PIN.at = Date.now();
        return { ok: true };
      }
      PIN.fails += 1;
      if (PIN.fails >= PIN_LOCK_FAILS) PIN.until = Date.now() + PIN_LOCK_MS;
      if (pinLockLeft() > 0) {
        return { ok: false, status: 429, retry: pinLockLeft(), error: '비밀번호를 5번 틀렸습니다. ' + pinLockLeft() + '초 뒤에 다시 시도해 주세요.' };
      }
      return { ok: false, status: 401, error: '비밀번호가 맞지 않습니다.' };
    });
  }

  function pinIsDefault(pin) { return String(pin || '').trim() === '9090'; }

  /* ─────────────── 응답 도우미 ─────────────── */
  function reply(status, data) {
    return {
      ok: status >= 200 && status < 300,
      status: status,
      json: function () { return Promise.resolve(data); }
    };
  }

  function fail(err, fallback) {
    return reply(err && err.status && err.status >= 400 ? err.status : 502,
      { error: (err && err.message) || fallback || '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
  }

  /* ─────────────── 댓글 쓰기 ─────────────── */
  function createInquiry(body) {
    body = body || {};
    var content = String(body.content || '').trim();
    var isRepair = content.indexOf('[REPAIR]') === 0;
    var digits = String(body.phone || '').replace(/\D/g, '');
    var pin = String(body.edit_pin || '').replace(/\D/g, '');
    if (content.length < 2) return pinError('댓글을 두 글자 이상 적어 주세요.');
    if (!isRepair && content.length > 500) return pinError('500자까지만 남길 수 있어요.');
    if (isRepair && content.length > 260000) return pinError('사진 용량이 너무 큽니다. 사진을 줄여 다시 보내 주세요.');
    /* 연락처는 선택 — 비워 두어도 저장한다. 적었다면 형식만 확인한다 */
    if (digits && (digits.length < 9 || digits.length > 11)) return pinError('연락처를 정확히 남겨 주세요 (예: 010-1234-5678).');
    if (pin && pin.length !== 4) return pinError('댓글 비밀번호는 숫자 4자리로 넣어 주세요.');
    var rawBike = String(body.bike_id == null ? '' : body.bike_id);
    var bikeId = /^\d+$/.test(rawBike) ? Number(rawBike) : null;

    var payload = {
      shop_id: SHOP_ID,
      bike_id: bikeId,
      bike_title: String(body.bike_title || '매물 전체 문의').slice(0, 80),
      writer_name: String(body.writer || '방문자').slice(0, 20) || '방문자',
      phone: digits,
      content: content,
      is_secret: body.is_secret === undefined ? false : !!body.is_secret
    };
    if (pin) payload.edit_pin = pin;

    function insert(data) {
      return sb('shop_inquiries', { method: 'POST', body: data, headers: PREFER });
    }
    return insert(payload).then(function (rows) {
      var row = rows && rows[0] || {};
      return reply(200, { ok: true, id: row.id, secret: payload.is_secret, pin_saved: !!pin });
    }).catch(function (err) {
      if (pin && (err.code === '42703' || /edit_pin/i.test(err.message || ''))) {
        delete payload.edit_pin;
        return insert(payload).then(function (rows) {
          var row = rows && rows[0] || {};
          return reply(200, { ok: true, id: row.id, secret: payload.is_secret, pin_saved: false });
        }).catch(function (e2) { return fail(e2, '댓글을 저장하지 못했어요.'); });
      }
      return fail(err, '댓글을 저장하지 못했어요.');
    });
  }

  function loadInquiryForPin(id) {
    return sb('shop_inquiries?select=id,content,is_secret,edit_pin&id=eq.' + id + '&shop_id=eq.' + SHOP_ID + '&limit=1')
      .then(function (rows) { return { row: rows && rows[0] || null, hasPin: true }; })
      .catch(function () {
        return sb('shop_inquiries?select=id,content,is_secret&id=eq.' + id + '&shop_id=eq.' + SHOP_ID + '&limit=1')
          .then(function (rows) { return { row: rows && rows[0] || null, hasPin: false }; });
      });
  }

  function checkCommentPin(id, pin) {
    pin = String(pin || '').replace(/\D/g, '');
    if (pin.length !== 4) return Promise.resolve({ ok: false, error: '작성할 때 넣은 비밀번호 4자리를 넣어 주세요.', status: 400 });
    return loadInquiryForPin(id).then(function (got) {
      if (!got.row) return { ok: false, error: '댓글을 찾지 못했어요. 새로고침해 주세요.', status: 404 };
      var stored = got.hasPin ? String(got.row.edit_pin || '').trim() : '';
      if (!stored) return { ok: false, error: EDIT_PIN_MISSING, status: 403 };
      if (pin !== stored) return { ok: false, error: '비밀번호가 맞지 않습니다.', status: 403 };
      return { ok: true };
    });
  }

  function editInquiry(id, body) {
    body = body || {};
    var content = String(body.content || '').trim();
    if (content.length < 2) return pinError('댓글을 두 글자 이상 적어 주세요.');
    if (content.length > 500) return pinError('500자까지만 남길 수 있어요.');
    return checkCommentPin(id, body.pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error });
      return sb('shop_inquiries?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, { method: 'PATCH', body: { content: content }, headers: PREFER })
        .then(function () { return reply(200, { ok: true, id: id, content: content }); })
        .catch(function (e) { return fail(e, '수정하지 못했어요.'); });
    });
  }

  function deleteInquiryByPin(id, body) {
    body = body || {};
    return checkCommentPin(id, body.pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error });
      return sb('shop_inquiries?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, { method: 'DELETE' })
        .then(function () { return reply(200, { ok: true }); })
        .catch(function (e) { return fail(e, '삭제하지 못했어요.'); });
    });
  }

  /* ─────────────── 사장님 API ─────────────── */
  function adminBikes() {
    return loadBikes();
  }

  function adminState(pin) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      return Promise.all([
        adminBikes(),
        sb('shop_inquiries?select=id,bike_id,bike_title,writer_name,phone,content,is_secret,reply_text,replied_at,created_at' +
          '&shop_id=eq.' + SHOP_ID + '&order=created_at.desc&limit=100').catch(function () { return []; })
      ]).then(function (both) {
        var inqs = (both[1] || []).map(function (q) {
          return {
            id: q.id,
            bike_id: q.bike_id,
            bike_title: q.bike_title || '매물 전체 문의',
            writer: q.writer_name || '방문자',
            phone: showPhone(q.phone),
            content: q.content || '',
            is_secret: !!q.is_secret,
            reply_text: q.reply_text || '',
            replied_at: q.reply_text ? kst(q.replied_at) : '',
            created_at: kst(q.created_at)
          };
        });
        return reply(200, { ok: true, bikes: both[0], inquiries: inqs, pin_is_default: pinIsDefault(pin) });
      });
    });
  }

  function bikePayload(body) {
    body = body || {};
    var brand = String(body.brand || '').trim().slice(0, 20);
    var model = String(body.model || '').trim().slice(0, 40);
    if (!brand) return { error: '브랜드를 골라 주세요.' };
    if (!model) return { error: '모델명을 적어 주세요.' };
    var year = Number(body.year), cc = Number(body.cc), mileage = Number(body.mileage), price = Number(body.price);
    if (!(year >= 1980 && year <= 2035)) return { error: '연식을 4자리로 적어 주세요 (예: 2023).' };
    if (!(cc >= 1)) return { error: '배기량(cc)을 적어 주세요.' };
    if (!(mileage >= 0)) return { error: '주행거리(km)를 적어 주세요.' };
    if (!(price >= 1)) return { error: '판매가격을 만원 단위로 적어 주세요.' };
    var photo = String(body.photo_data || '');
    return {
      data: {
        sale_type: body.sale_type === '신차' ? '신차' : '중고',
        brand: brand, model: model, year: year, cc: cc, mileage: mileage, price: price,
        doc_status: String(body.doc_status || '폐지완료').slice(0, 20) || '폐지완료',
        status: ['판매중', '예약중', '판매완료'].indexOf(body.status) >= 0 ? body.status : '판매중',
        photo_data: photo,
        memo: String(body.memo || '').slice(0, 300)
      }
    };
  }

  function adminCreateBike(pin, body) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      var p = bikePayload(body);
      if (p.error) return pinError(p.error);
      p.data.shop_id = SHOP_ID;
      p.data.is_sample = false;
      return sb('shop_bikes', { method: 'POST', body: p.data, headers: PREFER })
        .then(function (rows) { return reply(200, { ok: true, id: rows && rows[0] && rows[0].id }); })
        .catch(function (e) { return fail(e, '매물을 저장하지 못했어요.'); });
    });
  }

  function adminUpdateBike(pin, id, body) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      var p = bikePayload(body);
      if (p.error) return pinError(p.error);
      return sb('shop_bikes?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, { method: 'PATCH', body: p.data, headers: PREFER })
        .then(function (rows) {
          if (!rows || !rows.length) return pinError('매물을 찾지 못했어요. 새로고침해 주세요.', 404);
          return reply(200, { ok: true, id: id });
        })
        .catch(function (e) { return fail(e, '수정 내용을 저장하지 못했어요.'); });
    });
  }

  function adminPatchBike(pin, id, patch, okData) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      return sb('shop_bikes?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, { method: 'PATCH', body: patch, headers: PREFER })
        .then(function (rows) {
          if (!rows || !rows.length) return pinError('매물을 찾지 못했어요. 새로고침해 주세요.', 404);
          return reply(200, okData || { ok: true });
        })
        .catch(function (e) { return fail(e, '처리하지 못했어요.'); });
    });
  }

  function adminDeleteBike(pin, id) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      return sb('shop_bikes?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, { method: 'DELETE' })
        .then(function () { return reply(200, { ok: true }); })
        .catch(function (e) { return fail(e, '매물을 지우지 못했어요.'); });
    });
  }

  function adminBikePhotos(pin, id) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      return sb('shop_bikes?select=photo_data&id=eq.' + id + '&shop_id=eq.' + SHOP_ID + '&limit=1')
        .then(function (rows) {
          if (!rows || !rows.length) return pinError('매물을 찾지 못했어요.', 404);
          return reply(200, { ok: true, photos: parsePhotos(rows[0].photo_data) });
        })
        .catch(function (e) { return fail(e, '사진을 읽지 못했어요.'); });
    });
  }

  function adminReply(pin, id, body) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      var text = String((body || {}).reply_text || '').trim().slice(0, 400);
      if (text.length < 2) return pinError('답글을 두 글자 이상 적어 주세요.');
      var stamp = new Date().toISOString();
      return sb('shop_inquiries?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, {
        method: 'PATCH', body: { reply_text: text, replied_at: stamp }, headers: PREFER
      }).then(function (rows) {
        if (!rows || !rows.length) return pinError('댓글을 찾지 못했어요.', 404);
        return reply(200, { ok: true, reply_text: text, replied_at: kst(stamp) });
      }).catch(function (e) { return fail(e, '답글을 저장하지 못했어요.'); });
    });
  }

  function adminDeleteInquiry(pin, id) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      return sb('shop_inquiries?id=eq.' + id + '&shop_id=eq.' + SHOP_ID, { method: 'DELETE' })
        .then(function () { return reply(200, { ok: true }); })
        .catch(function (e) { return fail(e, '댓글을 지우지 못했어요.'); });
    });
  }

  function adminChangePin(pin, body) {
    return verifyPin(pin).then(function (chk) {
      if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
      var next = String((body || {}).new_pin || '').trim();
      if (!/^[A-Za-z0-9]{4,20}$/.test(next)) return pinError('새 비밀번호는 영문·숫자 4~20자로 정해 주세요.');
      return sb('shop_settings?shop_id=eq.' + SHOP_ID, {
        method: 'PATCH', body: { pin_code: next, updated_at: new Date().toISOString() }, headers: PREFER
      }).then(function () {
        PIN.ok = next; PIN.at = Date.now();
        return reply(200, { ok: true, message: '비밀번호를 바꿨습니다.' });
      }).catch(function (e) { return fail(e, '비밀번호를 바꾸지 못했어요.'); });
    });
  }

  /* ─────────────── fetch("api/...") 가로채기 ─────────────── */
  function headersOf(init) {
    var out = {};
    var h = (init && init.headers) || {};
    if (typeof h.forEach === 'function' && typeof h.get === 'function') {
      h.forEach(function (v, k) { out[String(k).toLowerCase()] = v; });
    } else {
      Object.keys(h).forEach(function (k) { out[String(k).toLowerCase()] = h[k]; });
    }
    return out;
  }

  function route(path, init) {
    init = init || {};
    var method = String(init.method || 'GET').toUpperCase();
    var body = null;
    if (init.body) { try { body = JSON.parse(init.body); } catch (e) { body = null; } }
    var pin = headersOf(init)['x-shop-pin'] || '';
    var m;

    if (method === 'GET' && (path === '/shop/load' || path === '/load')) {
      return loadShop().then(function (shop) { return reply(200, { shop: shop, live: true }); })
        .catch(function () { return reply(200, { live: false, shop: null, notice: '쇼룸 서버 연결 대기 중' }); });
    }
    if (method === 'POST' && (path === '/shop/inquiries' || path === '/shop/inquiry')) return createInquiry(body);
    if (method === 'POST' && (m = path.match(/^\/shop\/inquiries\/(\d+)\/edit$/))) return editInquiry(Number(m[1]), body);
    if (method === 'POST' && (m = path.match(/^\/shop\/inquiries\/(\d+)\/delete$/))) return deleteInquiryByPin(Number(m[1]), body);

    if (method === 'POST' && path === '/shop/admin/login') {
      return verifyPin(pin).then(function (chk) {
        if (!chk.ok) return reply(chk.status, { error: chk.error, retry_after: chk.retry || 0 });
        return reply(200, { ok: true, shop_id: SHOP_ID, pin_is_default: pinIsDefault(pin) });
      });
    }
    if (method === 'GET' && path === '/shop/admin/state') return adminState(pin);
    if (method === 'POST' && path === '/shop/admin/bikes') return adminCreateBike(pin, body);
    if (method === 'POST' && (m = path.match(/^\/shop\/admin\/bikes\/(\d+)\/update$/))) return adminUpdateBike(pin, Number(m[1]), body);
    if (method === 'PATCH' && (m = path.match(/^\/shop\/admin\/bikes\/(\d+)$/))) return adminUpdateBike(pin, Number(m[1]), body);
    if (method === 'POST' && (m = path.match(/^\/shop\/admin\/bikes\/(\d+)\/status$/))) {
      var st = String((body || {}).status || '');
      if (['판매중', '예약중', '판매완료'].indexOf(st) < 0) return pinError('판매중·예약중·판매완료 중에서 골라 주세요.');
      return adminPatchBike(pin, Number(m[1]), { status: st }, { ok: true, status: st });
    }
    if (method === 'POST' && (m = path.match(/^\/shop\/admin\/bikes\/(\d+)\/bump$/))) {
      return adminPatchBike(pin, Number(m[1]), { bumped_at: new Date().toISOString() }, { ok: true });
    }
    if (method === 'GET' && (m = path.match(/^\/shop\/admin\/bikes\/(\d+)\/photos$/))) return adminBikePhotos(pin, Number(m[1]));
    if (method === 'DELETE' && (m = path.match(/^\/shop\/admin\/bikes\/(\d+)$/))) return adminDeleteBike(pin, Number(m[1]));
    if (method === 'DELETE' && (m = path.match(/^\/shop\/admin\/inquiries\/(\d+)$/))) return adminDeleteInquiry(pin, Number(m[1]));
    if (method === 'POST' && (m = path.match(/^\/shop\/admin\/inquiries\/(\d+)\/reply$/))) return adminReply(pin, Number(m[1]), body);
    if (method === 'POST' && path === '/shop/admin/pin') return adminChangePin(pin, body);

    return reply(404, { error: '없는 주소입니다.' });
  }

  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (/^api\//.test(url)) return route('/' + url.slice(4), init || {});
    return nativeFetch(input, init);
  };

  /* ─────────────── ✨ 스튜디오 배경 변환 ─────────────── */
  var STUDIO_CDN = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
  var STUDIO_ASSETS = 'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/';
  var studioModule = null, studioLoading = null, studioBusy = false, studioTouched = false;

  function loadStudio() {
    if (studioModule) return Promise.resolve(studioModule);
    if (!studioLoading) {
      studioLoading = import(STUDIO_CDN).then(function (mod) {
        studioModule = mod;
        return mod;
      });
    }
    return studioLoading;
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      promise.then(function (v) { clearTimeout(t); resolve(v); },
                   function (e) { clearTimeout(t); reject(e); });
    });
  }

  function blobToImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }

  /* 누끼 딴 오토바이의 투명 여백을 잘라 낸 실체 영역(알파 기준)을 구한다.
     이걸 쓰지 않으면 사진 위·아래 투명 여백 때문에 피사체가 공중에 뜬다. */
  function trimBox(img) {
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, w: 1, h: 1 };
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    if (!g) return { x: 0, y: 0, w: w, h: h };
    g.drawImage(img, 0, 0);
    var d;
    try { d = g.getImageData(0, 0, w, h).data; } catch (e) { return { x: 0, y: 0, w: w, h: h }; }
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y++) {
      var row = y * w * 4;
      for (var x = 0; x < w; x++) {
        if (d[row + x * 4 + 3] > 14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return { x: 0, y: 0, w: w, h: h };
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  /* 누끼 딴 오토바이를 어두운 스튜디오 벽 + 바닥 그림자 위에 합성.
     투명 여백은 잘라 내고, 피사체 아래 끝을 바닥선에 딱 붙여(착지) 그린다. */
  function composeStudio(cutout) {
    return blobToImage(cutout).then(function (img) {
      var W = 900, H = 630;
      var canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      var g = canvas.getContext('2d');
      if (!g) throw new Error('canvas');

      var floorY = Math.round(H * 0.865);
      var wall = g.createLinearGradient(0, 0, 0, H);
      wall.addColorStop(0, '#22262C');
      wall.addColorStop(0.42, '#171A1F');
      wall.addColorStop(0.862, '#101216');
      wall.addColorStop(0.866, '#0B0C0F');
      wall.addColorStop(1, '#070809');
      g.fillStyle = wall;
      g.fillRect(0, 0, W, H);

      var glow = g.createRadialGradient(W * 0.5, H * 0.16, 8, W * 0.5, H * 0.16, W * 0.78);
      glow.addColorStop(0, 'rgba(255,255,255,0.13)');
      glow.addColorStop(0.55, 'rgba(255,255,255,0.035)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, W, floorY);

      /* 투명 여백을 잘라 실체만 — 바닥에 딱 붙게 */
      var box = trimBox(img);
      var maxW = W * 0.92, maxH = floorY - H * 0.055;
      var s = Math.min(maxW / box.w, maxH / box.h);
      var dw = box.w * s, dh = box.h * s;
      var dx = (W - dw) / 2, dy = floorY - dh;

      /* 바닥 그림자 — 피사체 폭에 맞춰 바닥선에 깔린다 */
      g.save();
      try { g.filter = 'blur(20px)'; } catch (e) {}
      g.fillStyle = 'rgba(0,0,0,0.66)';
      g.beginPath();
      g.ellipse(W / 2, floorY - dh * 0.004, Math.max(40, dw * 0.44), Math.max(10, dh * 0.045), 0, 0, Math.PI * 2);
      g.fill();
      g.restore();

      g.drawImage(img, box.x, box.y, box.w, box.h, dx, dy, dw, dh);

      var vign = g.createRadialGradient(W / 2, H * 0.45, H * 0.25, W / 2, H * 0.45, H * 0.95);
      vign.addColorStop(0, 'rgba(0,0,0,0)');
      vign.addColorStop(1, 'rgba(0,0,0,0.42)');
      g.fillStyle = vign;
      g.fillRect(0, 0, W, H);

      return canvas.toDataURL('image/jpeg', 0.9);
    });
  }

  /* 모델: 기본은 정밀 모델(isnet_fp16). 받기 실패하면 표준(isnet_quint8)으로 한 번 더
     시도하고, 그 뒤 한동안은 이 세션에서 곧바로 표준 모델을 쓴다. */
  var STUDIO_MODEL_KEY = 'shop_studio_model';
  function studioModel() {
    try { return sessionStorage.getItem(STUDIO_MODEL_KEY) === 'isnet_quint8' ? 'isnet_quint8' : 'isnet_fp16'; }
    catch (e) { return 'isnet_fp16'; }
  }
  function setStudioModel(m) { try { sessionStorage.setItem(STUDIO_MODEL_KEY, m); } catch (e) {} }

  function cutBackground(mod, blob, model, note) {
    return mod.removeBackground(blob, {
      model: model, publicPath: STUDIO_ASSETS, output: { format: 'image/png' }
    }).catch(function (err) {
      if (model !== 'isnet_fp16') throw err;
      if (note) note.textContent = '정밀 모델을 받지 못해 표준 모델로 다시 시도합니다…';
      setStudioModel('isnet_quint8');
      return mod.removeBackground(blob, {
        model: 'isnet_quint8', publicPath: STUDIO_ASSETS, output: { format: 'image/png' }
      });
    });
  }

  /* 사진 한 장을 스튜디오 컷으로. 실패하면 원본 그대로 돌려준다 */
  function studioConvert(dataUrl, opts) {
    opts = opts || {};
    if (studioBusy) return Promise.resolve(dataUrl);
    studioBusy = true;
    var note = document.getElementById('fStudioNote');
    if (note) note.textContent = '✨ 스튜디오 배경으로 바꾸는 중… (처음 한 번은 AI 모델을 받아 1분쯤 걸립니다)';
    return withTimeout(loadStudio().then(function (mod) {
      return nativeFetch(dataUrl).then(function (res) { return res.blob(); }).then(function (blob) {
        return cutBackground(mod, blob, studioModel(), note);
      }).then(composeStudio);
    }), 240000).then(function (out) {
      studioBusy = false;
      studioTouched = true;
      if (note) note.textContent = '✨ 스튜디오 배경으로 바꿨습니다 · 피사체를 바닥에 붙였어요 · 마음에 안 들면 ✕ 로 빼고 다시 고르세요';
      if (typeof window.compressToLimit === 'function') {
        return window.compressToLimit(out, 42000).catch(function () { return out; });
      }
      return out;
    }).catch(function (err) {
      studioBusy = false;
      if (note) note.textContent = '배경 변환에 실패해 원본 사진으로 유지합니다';
      try { if (typeof window.toast === 'function') window.toast('배경 변환에 실패해 원본 사진으로 유지합니다', true); } catch (e) {}
      return dataUrl;
    });
  }

  window.__studioDebug = { trimBox: trimBox, compose: composeStudio, convert: studioConvert, model: studioModel };

  window.studioConvert = studioConvert;
  window.studioOne = function (index) {
    var form = (window.SHOP && window.SHOP.form) || null;
    if (!form || !form.photos || !form.photos[index]) return;
    if (studioBusy) { try { window.toast('이미 사진 한 장을 변환하고 있습니다.', true); } catch (e) {} return; }
    var src = form.photos[index];
    studioConvert(src, { single: true }).then(function (out) {
      form.photos[index] = out;
      if (typeof window.renderFormPhotos === 'function') window.renderFormPhotos();
    });
  };

  /* 긴 변 640 기준으로 줄이고 42,000자 이하로 맞춘 JPEG data URL */
  function compressToLimit(dataUrl, maxBytes) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, 640 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round((img.naturalWidth || 640) * scale));
          canvas.height = Math.max(1, Math.round((img.naturalHeight || 640) * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          var q = 0.84, data = canvas.toDataURL('image/jpeg', q);
          var guard = 0;
          while (data.length > maxBytes && q > 0.4 && guard < 12) {
            q -= 0.08; guard += 1;
            data = canvas.toDataURL('image/jpeg', q);
          }
          resolve(data);
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }
  window.compressToLimit = compressToLimit;

  /* 사진 고를 때 자동 변환 스위치 상태 */
  window.studioOn = function () {
    var el = document.getElementById('fStudio');
    if (!el) return false;
    try {
      if (el.checked) sessionStorage.setItem('shop_studio', '1');
      else sessionStorage.removeItem('shop_studio');
    } catch (e) {}
    return !!el.checked;
  };

  window.__SB = {
    load: loadShop, verifyPin: verifyPin, sb: sb,
    priceText: priceText, kst: kst
  };
})();
