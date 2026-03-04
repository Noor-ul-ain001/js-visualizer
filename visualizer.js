/**
 * Visualizer — DOM updates, animations, and canvas timeline chart.
 */
class Visualizer {
  constructor() {
    this.els = {
      editor: document.getElementById('code-editor'),
      lineNumbers: document.getElementById('line-numbers'),
      highlightOverlay: document.getElementById('highlight-overlay'),
      callstackBody: document.getElementById('callstack-body'),
      callstackCount: document.getElementById('callstack-count'),
      memoryBody: document.getElementById('memory-body'),
      memoryCount: document.getElementById('memory-count'),
      consoleBody: document.getElementById('console-body'),
      statusBar: document.getElementById('status-bar'),
      statusText: null,
      canvas: document.getElementById('timeline-canvas'),
      chartEmpty: document.getElementById('chart-empty'),
      chartLegend: document.getElementById('chart-legend'),
    };
    this.els.statusText = this.els.statusBar.querySelector('.status-text');
    this.previousVars = {};
    this.lineHeight = 0;
    this._calcLineHeight();

    // Chart state
    this.chartData = [];
    this._resizeCanvas();

    // Debounced resize handler for responsive layout changes
    this._resizeTimeout = null;
    const onResize = () => {
      clearTimeout(this._resizeTimeout);
      this._resizeTimeout = setTimeout(() => {
        this._calcLineHeight();
        this._resizeCanvas();
      }, 100);
    };
    window.addEventListener('resize', onResize);
    // Also handle orientation change on mobile
    if (screen.orientation) {
      screen.orientation.addEventListener('change', onResize);
    }

    // Type → color mapping for chart
    this.typeColors = {
      var_declare:  '#34d399',
      var_assign:   '#fbbf24',
      func_declare: '#818cf8',
      func_call:    '#c084fc',
      console:      '#22d3ee',
      return:       '#f472b6',
      for_loop:     '#fb923c',
      while_loop:   '#fb923c',
      if_statement: '#60a5fa',
      expression:   '#6b7280',
    };

    this.typeLabels = {
      var_declare:  'Declare',
      var_assign:   'Assign',
      func_declare: 'Func Def',
      func_call:    'Call',
      console:      'Console',
      return:       'Return',
      for_loop:     'For',
      while_loop:   'While',
      if_statement: 'If',
      expression:   'Expr',
    };
  }

  _calcLineHeight() {
    const measure = document.createElement('div');
    measure.style.cssText = `
      position:absolute; visibility:hidden; white-space:pre;
      font-family:'JetBrains Mono','Cascadia Code','Fira Code','Consolas',monospace;
      font-size:0.78rem; line-height:1.7; padding:0;
    `;
    measure.textContent = 'X';
    document.body.appendChild(measure);
    this.lineHeight = measure.offsetHeight;
    document.body.removeChild(measure);
  }

  _resizeCanvas() {
    const canvas = this.els.canvas;
    const parent = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = parent.clientWidth * dpr;
    canvas.height = parent.clientHeight * dpr;
    canvas.style.width = parent.clientWidth + 'px';
    canvas.style.height = parent.clientHeight + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    this._drawChart();
  }

  // ===== Line Numbers =====
  updateLineNumbers() {
    const lines = this.els.editor.value.split('\n');
    let html = '';
    for (let i = 0; i < lines.length; i++) {
      html += `<span class="line-num" data-line="${i}">${i + 1}</span>`;
    }
    this.els.lineNumbers.innerHTML = html;
  }

  syncScroll() {
    this.els.lineNumbers.scrollTop = this.els.editor.scrollTop;
    this.els.highlightOverlay.style.top = -this.els.editor.scrollTop + 'px';
  }

  // ===== Line Highlighting =====
  highlightLine(lineNum, type = 'current') {
    const topOffset = 14;
    const top = topOffset + lineNum * this.lineHeight;

    const div = document.createElement('div');
    div.className = `line-highlight ${type}`;
    div.style.top = top + 'px';
    div.style.height = this.lineHeight + 'px';
    this.els.highlightOverlay.appendChild(div);

    const lineNumEl = this.els.lineNumbers.querySelector(`[data-line="${lineNum}"]`);
    if (lineNumEl && type === 'current') {
      this.els.lineNumbers.querySelectorAll('.line-num.active').forEach(el => el.classList.remove('active'));
      lineNumEl.classList.add('active');
    }
  }

  clearHighlights() {
    this.els.highlightOverlay.innerHTML = '';
    this.els.lineNumbers.querySelectorAll('.line-num.active').forEach(el => el.classList.remove('active'));
  }

  clearCurrentHighlight() {
    this.els.highlightOverlay.querySelectorAll('.line-highlight.current').forEach(el => el.remove());
  }

  markExecuted(lineNum) { this.highlightLine(lineNum, 'executed'); }
  markError(lineNum)    { this.highlightLine(lineNum, 'error'); }

  // ===== Call Stack =====
  updateCallStack(callStack, currentContext) {
    const frames = callStack && callStack.length > 0
      ? [{ name: 'Global', line: null, isGlobal: true }, ...callStack.map(f => ({ ...f, isGlobal: false }))]
      : [{ name: currentContext || 'Global', line: null, isGlobal: true }];

    let html = '';
    frames.forEach((frame, i) => {
      const isActive = i === frames.length - 1;
      const iconClass = frame.isGlobal ? 'global' : 'func';
      const iconText = frame.isGlobal ? 'G' : 'fn';
      const lineText = frame.line !== null ? `L${frame.line + 1}` : '';

      html += `
        <div class="stack-frame ${isActive ? 'active' : ''}">
          <div class="stack-frame-icon ${iconClass}">${iconText}</div>
          <span class="stack-frame-name">${this._esc(frame.name)}</span>
          <span class="stack-frame-line">${lineText}</span>
        </div>`;
    });
    this.els.callstackBody.innerHTML = html;
    this.els.callstackCount.textContent = frames.length;
  }

  // ===== Memory =====
  updateMemory(scopes) {
    if (!scopes || scopes.length === 0) {
      this.els.memoryBody.innerHTML = '<div class="empty-state"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg><span>No variables</span></div>';
      this.els.memoryCount.textContent = '0';
      return;
    }

    let totalVars = 0;
    let html = '';

    scopes.forEach(scope => {
      const vars = scope.vars;
      const varNames = Object.keys(vars);
      if (varNames.length === 0) return;
      totalVars += varNames.length;

      html += `<div class="scope-group"><div class="scope-label">${this._esc(scope.name)}</div>`;

      varNames.forEach(name => {
        const value = vars[name];
        const prevKey = `${scope.name}.${name}`;
        const prevVal = this.previousVars[prevKey];
        const isNew = prevVal === undefined && !(prevKey in this.previousVars);
        const isUpdated = !isNew && prevVal !== undefined && JSON.stringify(prevVal) !== JSON.stringify(value);

        const animClass = isNew ? 'new' : (isUpdated ? 'updated' : '');
        const typeClass = this._typeClass(value);
        const displayVal = this._displayVal(value);
        const typeName = this._typeName(value);

        html += `
          <div class="var-entry ${animClass}">
            <span class="var-name">${this._esc(name)}</span>
            <span class="var-equals">=</span>
            <span class="var-value ${typeClass}">${this._esc(displayVal)}</span>
            <span class="var-type">${typeName}</span>
          </div>`;

        this.previousVars[prevKey] = typeof value === 'object' ? JSON.parse(JSON.stringify(value || null)) : value;
      });

      html += '</div>';
    });

    this.els.memoryBody.innerHTML = html || '<div class="empty-state"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg><span>No variables</span></div>';
    this.els.memoryCount.textContent = totalVars;
  }

  _typeClass(v) {
    if (v === undefined || v === null) return 'undefined';
    if (typeof v === 'string') return v.startsWith('[Function:') ? 'function' : 'string';
    if (typeof v === 'number') return 'number';
    if (typeof v === 'boolean') return 'boolean';
    return '';
  }

  _typeName(v) {
    if (v === undefined) return 'undef';
    if (v === null) return 'null';
    if (typeof v === 'string') return v.startsWith('[Function:') ? 'fn' : 'str';
    if (typeof v === 'number') return 'num';
    if (typeof v === 'boolean') return 'bool';
    if (Array.isArray(v)) return 'arr';
    if (typeof v === 'object') return 'obj';
    return typeof v;
  }

  _displayVal(v) {
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'string') return v.startsWith('[Function:') ? v : `"${v}"`;
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch { return String(v); } }
    return String(v);
  }

  // ===== Console =====
  appendConsole(method, text) {
    const empty = this.els.consoleBody.querySelector('.empty-state');
    if (empty) empty.remove();

    const line = document.createElement('div');
    line.className = `console-line ${method === 'log' ? '' : method}`;

    const prefix = document.createElement('span');
    prefix.className = 'console-prefix';
    prefix.textContent = '>';

    const content = document.createElement('span');
    content.className = 'console-text';
    content.textContent = text;

    line.appendChild(prefix);
    line.appendChild(content);
    this.els.consoleBody.appendChild(line);
    this.els.consoleBody.scrollTop = this.els.consoleBody.scrollHeight;
  }

  clearConsole() {
    this.els.consoleBody.innerHTML = '<div class="empty-state"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg><span>Output appears here</span></div>';
  }

  // ===== Status =====
  setStatus(text, type = '') {
    this.els.statusBar.className = `status-bar ${type}`;
    this.els.statusText.textContent = text;
  }

  // ===== Timeline Chart =====
  addChartPoint(snapshot) {
    this.chartData.push({
      step: snapshot.step,
      line: snapshot.line,
      type: snapshot.type,
      stackDepth: (snapshot.callStack ? snapshot.callStack.length : 0) + 1,
      varCount: snapshot.scopes
        ? snapshot.scopes.reduce((sum, s) => sum + Object.keys(s.vars).length, 0)
        : 0,
    });

    if (this.els.chartEmpty) {
      this.els.chartEmpty.style.display = 'none';
    }

    this._updateLegend();
    this._drawChart();
  }

  _updateLegend() {
    const usedTypes = new Set(this.chartData.map(d => d.type));
    let html = '';
    usedTypes.forEach(type => {
      const color = this.typeColors[type] || '#6b7280';
      const label = this.typeLabels[type] || type;
      html += `<span class="chart-legend-item"><span class="chart-legend-swatch" style="background:${color}"></span>${label}</span>`;
    });
    this.els.chartLegend.innerHTML = html;
  }

  _drawChart() {
    const canvas = this.els.canvas;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;

    ctx.clearRect(0, 0, W, H);

    if (this.chartData.length === 0) return;

    const pad = { top: 12, right: 14, bottom: 24, left: 34 };
    const chartW = W - pad.left - pad.right;
    const chartH = H - pad.top - pad.bottom;

    const data = this.chartData;
    const maxSteps = Math.max(data.length, 2);
    const maxLine = Math.max(...data.map(d => d.line)) + 1;
    const maxStack = Math.max(...data.map(d => d.stackDepth), 1);
    const maxVars = Math.max(...data.map(d => d.varCount), 1);

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
    }

    // Y-axis label
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.font = '9px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Line', pad.left - 4, pad.top + 4);
    ctx.fillText(`${maxLine}`, pad.left - 4, pad.top + chartH + 2);

    // X-axis label
    ctx.textAlign = 'center';
    ctx.fillText('Steps', pad.left + chartW / 2, H - 2);

    // --- Draw variable count area ---
    ctx.beginPath();
    data.forEach((d, i) => {
      const x = pad.left + (i / (maxSteps - 1)) * chartW;
      const y = pad.top + chartH - (d.varCount / maxVars) * chartH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    // Close area
    const lastX = pad.left + ((data.length - 1) / (maxSteps - 1)) * chartW;
    ctx.lineTo(lastX, pad.top + chartH);
    ctx.lineTo(pad.left, pad.top + chartH);
    ctx.closePath();
    const areaGrad = ctx.createLinearGradient(0, pad.top, 0, pad.top + chartH);
    areaGrad.addColorStop(0, 'rgba(34,211,238,0.10)');
    areaGrad.addColorStop(1, 'rgba(34,211,238,0.01)');
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // --- Draw line-number trace (main line) ---
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(129,140,248,0.6)';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    data.forEach((d, i) => {
      const x = pad.left + (i / (maxSteps - 1)) * chartW;
      const y = pad.top + (d.line / maxLine) * chartH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Glow
    ctx.save();
    ctx.shadowColor = 'rgba(129,140,248,0.5)';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = 'rgba(129,140,248,0.3)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    data.forEach((d, i) => {
      const x = pad.left + (i / (maxSteps - 1)) * chartW;
      const y = pad.top + (d.line / maxLine) * chartH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // --- Draw stack depth line ---
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(192,132,252,0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    data.forEach((d, i) => {
      const x = pad.left + (i / (maxSteps - 1)) * chartW;
      const y = pad.top + chartH - (d.stackDepth / maxStack) * chartH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // --- Draw step dots ---
    data.forEach((d, i) => {
      const x = pad.left + (i / (maxSteps - 1)) * chartW;
      const y = pad.top + (d.line / maxLine) * chartH;
      const color = this.typeColors[d.type] || '#6b7280';
      const isLast = i === data.length - 1;

      ctx.beginPath();
      ctx.arc(x, y, isLast ? 4.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      if (isLast) {
        // Pulse ring on the latest point
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.3;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    });
  }

  clearChart() {
    this.chartData = [];
    if (this.els.chartEmpty) {
      this.els.chartEmpty.style.display = '';
    }
    this.els.chartLegend.innerHTML = '';
    this._resizeCanvas();
  }

  // ===== Full Reset =====
  resetAll() {
    this.clearHighlights();
    this.clearConsole();
    this.clearChart();
    this.previousVars = {};
    this.els.callstackBody.innerHTML = '<div class="empty-state"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/></svg><span>Stack is empty</span></div>';
    this.els.callstackCount.textContent = '0';
    this.els.memoryBody.innerHTML = '<div class="empty-state"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg><span>No variables</span></div>';
    this.els.memoryCount.textContent = '0';
    this.setStatus('Ready');
  }

  _esc(str) {
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
  }
}
