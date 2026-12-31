/* =====================================================================
 * app.js — 页面交互：输入解析、单步/运行、布局渲染、指标、轨迹导出
 * 依赖：core.js（MemAllocCore）、strategy.js（MemAllocStrategy）、cases.js
 * ===================================================================== */
(function () {
  'use strict';

  var Core = window.MemAllocCore;
  var St = window.MemAllocStrategy;
  var CASES = window.MemAllocCases || [];

  function $(id) { return document.getElementById(id); }

  var dom = {};
  var caseMap = {};
  var customOption = null;
  var toastTimer = null;
  var lastFocus = null;

  var CUSTOM_ID = '__custom__';

  var S = {
    total: 90,
    strategy: 'ff',
    ops: [],
    pos: 0,
    caseId: '',
    caseNote: '',
    ff: [],
    bf: [],
    steps: [],
    otherSteps: []
  };

  /* ---------------- 指令解析与格式化 ---------------- */
  function opText(op) {
    return op.op === 'alloc' ? 'alloc ' + op.id + ' ' + op.size : 'free ' + op.id;
  }

  function opsToText(ops) {
    return ops.map(opText).join('\n');
  }

  function copyOps(ops) {
    return ops.map(function (o) {
      return o.op === 'alloc'
        ? { op: 'alloc', id: o.id, size: o.size }
        : { op: 'free', id: o.id };
    });
  }

  function parseOps(text) {
    var ops = [];
    var errors = [];
    text.split(/\r?\n/).forEach(function (line, i) {
      var s = line.trim();
      if (!s || s.charAt(0) === '#') return;
      var p = s.split(/[\s,，]+/);
      var kw = (p[0] || '').toLowerCase();
      if (kw === 'alloc' || kw === 'a') {
        if (p.length < 3) {
          errors.push('第 ' + (i + 1) + ' 行：alloc 需要编号和大小');
          return;
        }
        var size = Number(p[2]);
        if (!isFinite(size) || Math.floor(size) !== size) {
          errors.push('第 ' + (i + 1) + ' 行：大小必须是整数');
          return;
        }
        ops.push({ op: 'alloc', id: p[1], size: size });
      } else if (kw === 'free' || kw === 'f' || kw === 'release') {
        if (p.length < 2) {
          errors.push('第 ' + (i + 1) + ' 行：free 需要编号');
          return;
        }
        ops.push({ op: 'free', id: p[1] });
      } else {
        errors.push('第 ' + (i + 1) + ' 行：无法识别的操作 "' + p[0] + '"');
      }
    });
    return { ops: ops, errors: errors };
  }

  /* ---------------- 状态快照与模拟 ---------------- */
  function segsOf(snapshot) {
    var segs = [];
    Object.keys(snapshot.allocs).forEach(function (id) {
      var a = snapshot.allocs[id];
      segs.push({
        type: 'alloc',
        id: id,
        start: a.start,
        end: a.start + a.len,
        len: a.len
      });
    });
    snapshot.free.forEach(function (b) {
      segs.push({
        type: 'free',
        id: '空闲',
        start: b.start,
        end: b.start + b.len,
        len: b.len
      });
    });
    segs.sort(function (a, b) { return a.start - b.start; });
    return segs;
  }

  function layoutTextFromSegs(segs) {
    return segs.map(function (s) {
      return s.id + '[' + s.start + ',' + s.end + ')';
    }).join('  ');
  }

  function makeStep(index, op, result, snapshot) {
    var segs = segsOf(snapshot);
    return {
      index: index,
      op: op,
      cmd: op ? opText(op) : '初始状态',
      result: result,
      snapshot: snapshot,
      segs: segs,
      layoutText: layoutTextFromSegs(segs)
    };
  }

  function simulate(total, ops, strategyKey) {
    var mem = new Core.Memory(total);
    var pick = St.get(strategyKey).pick;
    var steps = [makeStep(0, null, null, mem.snapshot())];
    ops.forEach(function (op, i) {
      var r = mem.apply(op, pick);
      steps.push(makeStep(i + 1, op, r, mem.snapshot()));
    });
    return steps;
  }

  function compute() {
    S.steps = [];
    S.otherSteps = [];
    try {
      S.ff = simulate(S.total, S.ops, 'ff');
      S.bf = simulate(S.total, S.ops, 'bf');
    } catch (err) {
      S.ff = [];
      S.bf = [];
      S.caseNote = '模拟失败：' + (err && err.message ? err.message : String(err));
      return;
    }
    S.steps = S.strategy === 'ff' ? S.ff : S.bf;
    S.otherSteps = S.strategy === 'ff' ? S.bf : S.ff;
    for (var i = 0; i < S.steps.length; i++) {
      S.steps[i].diff = S.steps[i].layoutText !== S.otherSteps[i].layoutText;
    }
    if (S.pos >= S.steps.length) S.pos = Math.max(0, S.steps.length - 1);
    if (S.pos < 0) S.pos = 0;
  }

  /* ---------------- 渲染：内存条带 ---------------- */
  function blockKey(s) {
    return s.type + '|' + s.id + '|' + s.start + '|' + s.end;
  }

  function renderBlocks(cur, prev) {
    var bar = dom.memoryBar;
    bar.innerHTML = '';
    var total = S.total;
    var prevKeys = null;
    if (prev) {
      prevKeys = {};
      prev.segs.forEach(function (s) { prevKeys[blockKey(s)] = true; });
    }

    cur.segs.forEach(function (s) {
      var pct = total > 0 ? (s.len / total) * 100 : 0;
      var changed = prevKeys ? !prevKeys[blockKey(s)] : false;

      var div = document.createElement('div');
      var cls = 'mem-block ' + s.type;
      if (changed) cls += ' highlight';
      if (pct < 8) cls += ' narrow';
      if (pct < 3.2) cls += ' tiny';
      div.className = cls;
      div.style.width = pct + '%';
      div.setAttribute('role', 'listitem');

      var label = s.type === 'alloc' ? '进程 ' + s.id : '空闲区';
      div.title = label + ' [' + s.start + ', ' + s.end + ') · 长度 ' + s.len;
      div.setAttribute('aria-label', div.title);

      if (pct >= 3.2) {
        var idEl = document.createElement('span');
        idEl.className = 'block-id';
        idEl.textContent = s.id;
        div.appendChild(idEl);

        if (pct >= 8) {
          var sizeEl = document.createElement('span');
          sizeEl.className = 'block-size';
          sizeEl.textContent = s.len;
          div.appendChild(sizeEl);
        }
      }

      bar.appendChild(div);
    });

    bar.setAttribute('aria-label', '内存布局：' + cur.layoutText);
  }

  /* ---------------- 渲染：地址刻度尺 ---------------- */
  function renderRuler(segs, total) {
    dom.ruler.innerHTML = '';
    if (!segs || !segs.length || !(total > 0)) return;

    var marks = segs.map(function (s) { return s.start; });
    marks.push(total);

    var minGap = 5.5;
    var kept = [];

    for (var i = 0; i < marks.length; i++) {
      var m = marks[i];
      var pct = (m / total) * 100;
      var isFirst = i === 0;
      var isLast = i === marks.length - 1;

      if (isFirst || isLast) {
        kept.push({ m: m, pct: pct });
        continue;
      }
      if (pct < minGap || 100 - pct < minGap) continue;
      var prevMark = kept[kept.length - 1];
      if (prevMark && pct - prevMark.pct < minGap) continue;
      kept.push({ m: m, pct: pct });
    }

    kept.forEach(function (k, idx) {
      var tick = document.createElement('div');
      var cls = 'tick';
      if (idx === 0) cls += ' start';
      else if (idx === kept.length - 1) cls += ' end';
      tick.className = cls;
      tick.style.left = k.pct + '%';
      tick.textContent = k.m;
      dom.ruler.appendChild(tick);
    });
  }

  /* ---------------- 渲染：指标 / 空闲区间 / 校验 / 提示 ---------------- */
  function renderMetrics(cur) {
    var m = cur.snapshot.metrics;
    dom.mTotalFree.textContent = m.freeTotal;
    dom.mMaxFree.textContent = m.freeMax;
    dom.mFreeCount.textContent = m.freeCount;

    var el = dom.mStepResult;
    if (!cur.result) {
      el.textContent = '—';
      el.className = 'metric-value status-text muted';
      el.title = '初始状态，尚未执行操作';
      return;
    }

    var r = cur.result;
    if (r.ok) {
      el.textContent = cur.op.op === 'alloc'
        ? '成功 @ ' + r.start
        : '已释放 @ ' + r.start;
      el.className = 'metric-value status-text ok';
      el.title = cur.op.op === 'alloc'
        ? '分配成功，起始地址 ' + r.start
        : '释放成功，原起始地址 ' + r.start;
    } else {
      el.textContent = '失败';
      el.className = 'metric-value status-text fail';
      el.title = r.reason || '操作失败';
    }
  }

  function renderRanges(snapshot) {
    if (!snapshot.free.length) {
      dom.freeRanges.textContent = '空闲区间：无（内存已占满）';
      return;
    }
    dom.freeRanges.textContent = '空闲区间：' + snapshot.free.map(function (b) {
      return '[' + b.start + ', ' + (b.start + b.len) + ')';
    }).join('   ');
  }

  function renderHealth(snapshot) {
    var c = snapshot.checks;
    dom.healthPill.className = 'health-pill' + (c.ok ? '' : ' error');
    dom.healthText.textContent = c.ok ? '✓ 校验正常' : '✕ 校验异常';
    var tip = '不重叠 ' + (c.noOverlap ? '✓' : '✕') +
      ' · 守恒 ' + (c.conservation ? '✓' : '✕') +
      ' · 合并完整 ' + (c.merged ? '✓' : '✕');
    if (c.messages && c.messages.length) tip += ' · ' + c.messages.join('；');
    dom.healthTooltip.textContent = tip;
  }

  function renderAlert(cur) {
    if (cur.result && !cur.result.ok) {
      dom.alertBar.hidden = false;
      dom.alertBar.innerHTML = '';
      var strong = document.createElement('strong');
      strong.textContent = '第 ' + cur.index + ' 步失败：';
      dom.alertBar.appendChild(strong);
      dom.alertBar.appendChild(document.createTextNode(
        (cur.result.reason || '操作失败') + '（失败不改变内存状态，指标与上一步一致）'
      ));
    } else {
      dom.alertBar.hidden = true;
      dom.alertBar.textContent = '';
    }
  }

  function renderDiff(cur) {
    var otherKey = S.strategy === 'ff' ? 'bf' : 'ff';
    var otherShort = otherKey.toUpperCase();
    var diff = !!cur.diff;
    dom.diffBadge.className = 'diff-badge' + (diff ? ' diff' : '');
    dom.diffBadge.textContent = diff
      ? '与 ' + otherShort + ' 分歧'
      : '与 ' + otherShort + ' 一致';
    dom.diffBadge.title = (cur.index === 0 ? '当前状态' : '本步') +
      St.get(S.strategy).name + '与' + St.get(otherKey).name +
      (diff
        ? '的内存布局不同；时间轴上琥珀色节点表示分歧步'
        : '的内存布局相同');
  }

  /* ---------------- 渲染：时间轴 / 指令聚光灯 / 控件 ---------------- */
  function renderTimeline(maxStep) {
    var inner = dom.timelineInner;
    var nodes = dom.timelineNodes;
    var track = dom.timelineTrack;

    var dense = maxStep > 18 && maxStep <= 40;
    var ultra = maxStep > 40;
    inner.classList.toggle('dense', dense);
    inner.classList.toggle('ultra', ultra);

    var pitch = ultra ? 12 : dense ? 20 : 24;
    var nodeSize = ultra ? 6 : dense ? 10 : 16;
    inner.style.minWidth = (maxStep * pitch + 24) + 'px';

    nodes.innerHTML = '';
    var frag = document.createDocumentFragment();
    S.steps.forEach(function (st, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var cls = 'node-btn';
      if (idx < S.pos) cls += ' done';
      if (idx === S.pos) cls += ' current';
      if (idx === S.pos && st.result && !st.result.ok) cls += ' failed';
      if (st.diff) cls += ' diff';
      btn.className = cls;

      var tip = idx === 0
        ? '初始状态'
        : '步骤 ' + idx + '：' + st.cmd +
          (st.result && !st.result.ok ? '（失败）' : '') +
          (st.diff ? ' · 与另一策略分歧' : '');
      btn.title = tip;
      btn.setAttribute('aria-label', tip);
      btn.dataset.step = String(idx);
      frag.appendChild(btn);
    });
    nodes.appendChild(frag);

    var ratio = maxStep === 0 ? 0 : S.pos / maxStep;
    dom.timelineFill.style.width =
      'calc(' + (ratio * 100).toFixed(4) + '% - ' + (ratio * nodeSize).toFixed(3) + 'px)';

    if (track.scrollWidth > track.clientWidth + 1) {
      var node = nodes.children[S.pos];
      if (node) {
        var center = node.offsetLeft + node.offsetWidth / 2;
        var target = center - track.clientWidth / 2;
        var maxScroll = track.scrollWidth - track.clientWidth;
        track.scrollLeft = Math.max(0, Math.min(maxScroll, target));
      }
    } else {
      track.scrollLeft = 0;
    }
  }

  function renderSpotlight(cur, prev) {
    dom.cmdPrev.textContent = prev ? prev.cmd : '—';
    dom.cmdPrev.title = prev ? prev.cmd : '没有上一步';

    dom.cmdCurrent.textContent = cur.cmd;
    dom.cmdCurrent.title = cur.cmd;
    var cls = 'cmd-current';
    if (cur.index === 0) cls += ' init';
    else if (cur.result && !cur.result.ok) cls += ' failed';
    dom.cmdCurrent.className = cls;

    var next = S.pos < S.steps.length - 1 ? S.steps[S.pos + 1] : null;
    dom.cmdNext.textContent = next ? next.cmd : '已结束';
    dom.cmdNext.title = next ? next.cmd : '已经是最后一步';
  }

  function renderControls(maxStep) {
    dom.btnPrev.disabled = S.pos === 0;
    dom.btnReset.disabled = S.pos === 0;
    dom.btnNext.disabled = S.pos === maxStep;
    dom.btnEnd.disabled = S.pos === maxStep;
    dom.stepCounter.textContent = S.pos + ' / ' + maxStep;
    dom.stepCounter.title = '当前第 ' + S.pos + ' 步，共 ' + maxStep + ' 步';
  }

  function syncCaseUI() {
    dom.caseNote.textContent = S.caseNote || '';

    if (S.caseId === CUSTOM_ID) {
      if (!customOption.parentNode) dom.caseSelect.appendChild(customOption);
    } else if (customOption.parentNode) {
      customOption.parentNode.removeChild(customOption);
    }
    if (dom.caseSelect.value !== S.caseId) dom.caseSelect.value = S.caseId;
  }

  function render() {
    if (!S.steps.length) {
      syncCaseUI();
      return;
    }
    var maxStep = S.steps.length - 1;
    if (S.pos > maxStep) S.pos = maxStep;

    var cur = S.steps[S.pos];
    var prev = S.pos > 0 ? S.steps[S.pos - 1] : null;

    renderBlocks(cur, prev);
    renderRuler(cur.segs, S.total);
    renderMetrics(cur);
    renderRanges(cur.snapshot);
    renderHealth(cur.snapshot);
    renderAlert(cur);
    renderDiff(cur);
    renderTimeline(maxStep);
    renderSpotlight(cur, prev);
    renderControls(maxStep);
    syncCaseUI();
  }

  /* ---------------- 状态操作 ---------------- */
  function goStep(n) {
    if (!S.steps.length) return false;
    var maxStep = S.steps.length - 1;
    var next = Math.max(0, Math.min(maxStep, n));
    if (next === S.pos) return false;
    S.pos = next;
    render();
    return true;
  }

  function stepNext() { return goStep(S.pos + 1); }
  function stepPrev() { return goStep(S.pos - 1); }
  function stepReset() { return goStep(0); }
  function stepEnd() { return goStep(S.steps.length - 1); }

  function updateSegmented() {
    Array.prototype.forEach.call(document.querySelectorAll('.segmented button'), function (btn) {
      var active = btn.dataset.algo === S.strategy;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setStrategy(key) {
    if (!St.get(key) || S.strategy === key) return;
    S.strategy = key;
    updateSegmented();
    compute();
    render();
  }

  function findCase(id) {
    return caseMap[id] || null;
  }

  function loadPreset(id) {
    var c = findCase(id);
    if (!c) return;
    S.total = c.total;
    S.ops = copyOps(c.ops);
    S.caseId = c.id;
    S.caseNote = c.note || '';
    S.pos = 0;
    dom.totalMemInput.value = S.total;
    compute();
    render();
  }

  function applyTotal() {
    var raw = Number(dom.totalMemInput.value);
    if (!isFinite(raw)) raw = S.total;
    var val = Math.max(10, Math.min(10000, Math.floor(raw)));
    dom.totalMemInput.value = val;
    if (val === S.total) return;
    S.total = val;
    S.pos = 0;
    S.caseId = CUSTOM_ID;
    S.caseNote = '自定义序列 · 已调整总内存 T = ' + val;
    compute();
    render();
  }

  /* ---------------- 编辑序列弹窗 ---------------- */
  function clearModalErrors() {
    dom.modalErrors.hidden = true;
    dom.modalErrors.innerHTML = '';
  }

  function showModalErrors(errors) {
    dom.modalErrors.hidden = false;
    dom.modalErrors.innerHTML = '';
    var ul = document.createElement('ul');
    errors.forEach(function (msg) {
      var li = document.createElement('li');
      li.textContent = msg;
      ul.appendChild(li);
    });
    dom.modalErrors.appendChild(ul);
  }

  function openModal() {
    lastFocus = document.activeElement;
    dom.seqTextarea.value = S.ops.length ? opsToText(S.ops) : '';
    clearModalErrors();

    var preset = findCase(S.caseId);
    dom.btnRestoreCase.disabled = !preset;
    dom.btnRestoreCase.title = preset
      ? '恢复为「' + preset.name + '」的原始序列'
      : '当前已是自定义序列';

    dom.editModal.classList.add('open');
    dom.editModal.setAttribute('aria-hidden', 'false');
    setTimeout(function () {
      dom.seqTextarea.focus();
      var len = dom.seqTextarea.value.length;
      dom.seqTextarea.setSelectionRange(len, len);
    }, 0);
  }

  function closeModal() {
    dom.editModal.classList.remove('open');
    dom.editModal.setAttribute('aria-hidden', 'true');
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  function applyModal() {
    var parsed = parseOps(dom.seqTextarea.value);
    if (parsed.errors.length) {
      showModalErrors(parsed.errors);
      return;
    }
    S.ops = parsed.ops;
    S.pos = 0;
    S.caseId = CUSTOM_ID;
    S.caseNote = parsed.ops.length
      ? '自定义序列 · 共 ' + parsed.ops.length + ' 步'
      : '自定义序列为空，点击“编辑序列”添加指令';
    closeModal();
    compute();
    render();
    toast('已应用序列');
  }

  function restoreCurrentCase() {
    var preset = findCase(S.caseId);
    if (!preset) return;
    dom.seqTextarea.value = opsToText(preset.ops);
    clearModalErrors();
    dom.seqTextarea.focus();
  }

  /* ---------------- 导出轨迹（与 experiments/traces 同构） ---------------- */
  function exportTrace() {
    if (!S.steps.length) return;

    var lines = [];
    for (var i = 1; i < S.steps.length; i++) {
      var st = S.steps[i];
      var r = st.result;
      var rec = {
        step: st.index,
        op: st.op.op,
        id: st.op.id,
        size: st.op.op === 'alloc' ? st.op.size : undefined,
        result: r.ok ? 'ok' : 'fail',
        reason: r.ok ? undefined : r.reason,
        selected: r.ok && st.op.op === 'alloc' ? r.start : null,
        allocs: st.snapshot.allocs,
        free_blocks: st.snapshot.free,
        metrics: {
          free_total: st.snapshot.metrics.freeTotal,
          free_max: st.snapshot.metrics.freeMax,
          free_count: st.snapshot.metrics.freeCount
        },
        checks: st.snapshot.checks,
        diff: !!st.diff
      };
      lines.push(JSON.stringify(rec));
    }

    var last = S.steps[S.steps.length - 1];
    lines.push(JSON.stringify({
      summary: true,
      case_total: S.total,
      strategy: S.strategy,
      steps: S.steps.length - 1,
      failCount: S.steps.slice(1).filter(function (st) {
        return st.result && !st.result.ok;
      }).length,
      checks: last.snapshot.checks
    }));

    var blob = new Blob([lines.join('\n') + '\n'], { type: 'application/jsonl' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'trace-' + S.total + '-' + S.strategy + '.jsonl';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('已导出 trace-' + S.total + '-' + S.strategy + '.jsonl');
  }

  /* ---------------- Toast ---------------- */
  function toast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toast.classList.remove('show');
    }, 2000);
  }

  /* ---------------- 键盘快捷键 ---------------- */
  function isEditableTarget(t) {
    if (!t || !t.tagName) return false;
    var tag = t.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || t.isContentEditable;
  }

  function onKeydown(e) {
    if (dom.editModal.classList.contains('open')) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
      return;
    }
    if (isEditableTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    var onButton = !!(e.target && e.target.closest && e.target.closest('button'));

    if (e.key === 'ArrowRight' || e.key === ' ') {
      if (e.key === ' ' && onButton) return;
      e.preventDefault();
      stepNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepPrev();
    } else if (e.key === 'Home') {
      e.preventDefault();
      stepReset();
    } else if (e.key === 'End') {
      e.preventDefault();
      stepEnd();
    } else if (e.key.toLowerCase() === 'r') {
      e.preventDefault();
      stepReset();
    } else if (e.key === '1') {
      setStrategy('ff');
    } else if (e.key === '2') {
      setStrategy('bf');
    }
  }

  /* ---------------- 初始化 ---------------- */
  function cacheDom() {
    dom.caseSelect = $('caseSelect');
    dom.totalMemInput = $('totalMemInput');
    dom.memoryBar = $('memoryBar');
    dom.ruler = $('ruler');
    dom.freeRanges = $('freeRanges');
    dom.alertBar = $('alertBar');
    dom.mTotalFree = $('mTotalFree');
    dom.mMaxFree = $('mMaxFree');
    dom.mFreeCount = $('mFreeCount');
    dom.mStepResult = $('mStepResult');
    dom.healthPill = $('healthPill');
    dom.healthText = $('healthText');
    dom.healthTooltip = $('healthTooltip');
    dom.diffBadge = $('diffBadge');
    dom.caseNote = $('caseNote');
    dom.btnReset = $('btnReset');
    dom.btnPrev = $('btnPrev');
    dom.btnNext = $('btnNext');
    dom.btnEnd = $('btnEnd');
    dom.stepCounter = $('stepCounter');
    dom.timelineTrack = $('timelineTrack');
    dom.timelineInner = $('timelineInner');
    dom.timelineFill = $('timelineFill');
    dom.timelineNodes = $('timelineNodes');
    dom.cmdPrev = $('cmdPrev');
    dom.cmdCurrent = $('cmdCurrent');
    dom.cmdNext = $('cmdNext');
    dom.btnEditSeq = $('btnEditSeq');
    dom.btnExport = $('btnExport');
    dom.editModal = $('editModal');
    dom.seqTextarea = $('seqTextarea');
    dom.modalErrors = $('modalErrors');
    dom.btnRestoreCase = $('btnRestoreCase');
    dom.btnCancelEdit = $('btnCancelEdit');
    dom.btnApplyEdit = $('btnApplyEdit');
    dom.toast = $('toast');
  }

  function initCaseSelect() {
    CASES.forEach(function (c) {
      caseMap[c.id] = c;
      var opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      dom.caseSelect.appendChild(opt);
    });
    customOption = document.createElement('option');
    customOption.value = CUSTOM_ID;
    customOption.textContent = '自定义序列';
  }

  function bind() {
    dom.caseSelect.addEventListener('change', function () {
      if (dom.caseSelect.value === CUSTOM_ID) return;
      loadPreset(dom.caseSelect.value);
    });

    Array.prototype.forEach.call(document.querySelectorAll('.segmented button'), function (btn) {
      btn.addEventListener('click', function () { setStrategy(btn.dataset.algo); });
    });

    dom.totalMemInput.addEventListener('change', applyTotal);

    dom.btnNext.addEventListener('click', stepNext);
    dom.btnPrev.addEventListener('click', stepPrev);
    dom.btnReset.addEventListener('click', stepReset);
    dom.btnEnd.addEventListener('click', stepEnd);

    dom.timelineNodes.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.node-btn') : null;
      if (!btn) return;
      goStep(Number(btn.dataset.step));
    });

    dom.btnEditSeq.addEventListener('click', openModal);
    dom.btnCancelEdit.addEventListener('click', closeModal);
    dom.btnApplyEdit.addEventListener('click', applyModal);
    dom.btnRestoreCase.addEventListener('click', restoreCurrentCase);
    dom.editModal.addEventListener('click', function (e) {
      if (e.target === dom.editModal) closeModal();
    });
    dom.seqTextarea.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        applyModal();
      }
    });

    dom.btnExport.addEventListener('click', exportTrace);
    document.addEventListener('keydown', onKeydown);
  }

  function boot() {
    cacheDom();
    if (!Core || !St) {
      dom.freeRanges.textContent = '脚本加载失败：缺少 core.js 或 strategy.js';
      return;
    }
    initCaseSelect();
    bind();
    updateSegmented();

    if (CASES.length) {
      loadPreset(CASES[0].id);
    } else {
      S.caseId = CUSTOM_ID;
      S.caseNote = '自定义序列';
      compute();
      render();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
