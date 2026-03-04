/**
 * App — wires interpreter + visualizer + UI events.
 */
(function () {
  const interpreter = new Interpreter();
  const viz = new Visualizer();

  const editor = document.getElementById('code-editor');
  const btnRun = document.getElementById('btn-run');
  const btnStep = document.getElementById('btn-step');
  const btnReset = document.getElementById('btn-reset');
  const btnClearConsole = document.getElementById('btn-clear-console');
  const speedSlider = document.getElementById('speed-slider');

  let isRunning = false;
  let isParsed = false;
  let autoRunTimer = null;
  let executedLinesList = [];
  let speed = 500;

  // --- Init ---
  viz.updateLineNumbers();

  // --- Speed slider ---
  speedSlider.addEventListener('input', () => {
    speed = parseInt(speedSlider.value, 10);
  });

  // --- Editor events ---
  editor.addEventListener('input', () => {
    viz.updateLineNumbers();
    if (isParsed) resetState();
  });

  editor.addEventListener('scroll', () => viz.syncScroll());

  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = editor.value.substring(0, s) + '  ' + editor.value.substring(end);
      editor.selectionStart = editor.selectionEnd = s + 2;
      viz.updateLineNumbers();
    }
  });

  // --- Button events ---
  btnRun.addEventListener('click', () => {
    if (isRunning) { stopAutoRun(); return; }
    startAutoRun();
  });

  btnStep.addEventListener('click', () => {
    if (isRunning) stopAutoRun();
    if (!isParsed) parseCode();
    executeNextStep();
  });

  btnReset.addEventListener('click', () => {
    stopAutoRun();
    resetState();
  });

  btnClearConsole.addEventListener('click', () => viz.clearConsole());

  // --- Core ---
  function parseCode() {
    const code = editor.value;
    if (!code.trim()) {
      viz.setStatus('No code to execute', 'error');
      return false;
    }

    interpreter.parse(code);

    if (interpreter.error) {
      viz.setStatus(`Parse error: ${interpreter.error}`, 'error');
      return false;
    }

    isParsed = true;
    editor.readOnly = true;
    editor.style.opacity = '0.8';
    executedLinesList = [];
    viz.clearHighlights();
    viz.clearChart();
    viz.previousVars = {};
    viz.updateCallStack([], 'Global');
    viz.setStatus(`Parsed ${interpreter.steps.length} steps — ready`, 'running');
    return true;
  }

  function executeNextStep() {
    if (interpreter.done) {
      viz.setStatus('Execution complete', 'done');
      finishExecution();
      return;
    }

    const snapshot = interpreter.executeNextStep();
    if (!snapshot) { finishExecution(); return; }

    if (snapshot.error) {
      viz.clearCurrentHighlight();
      viz.markError(snapshot.line);
      viz.setStatus(snapshot.error, 'error');
      finishExecution();
      return;
    }

    if (snapshot.done && !snapshot.line && snapshot.line !== 0) {
      viz.setStatus('Execution complete', 'done');
      finishExecution();
      return;
    }

    // Visuals
    viz.clearCurrentHighlight();
    executedLinesList.forEach(l => viz.markExecuted(l));
    viz.highlightLine(snapshot.line, 'current');
    executedLinesList.push(snapshot.line);

    viz.updateCallStack(snapshot.callStack || [], 'Global');
    viz.updateMemory(snapshot.scopes);

    // Chart
    viz.addChartPoint(snapshot);

    // Console
    if (snapshot.newConsole) {
      snapshot.newConsole.forEach(entry => viz.appendConsole(entry.method, entry.text));
    }

    // Status
    const stepNum = snapshot.step + 1;
    const total = interpreter.steps.length;
    viz.setStatus(`Step ${stepNum}/${total}  |  Line ${snapshot.line + 1}  |  ${describeStep(snapshot)}`, 'running');

    if (snapshot.done) {
      setTimeout(() => {
        viz.setStatus('Execution complete', 'done');
        finishExecution();
      }, 250);
    }
  }

  function describeStep(s) {
    const map = {
      var_declare: 'Declared variable',
      var_assign: 'Updated variable',
      func_declare: 'Declared function',
      func_call: 'Function call',
      console: 'Console output',
      return: 'Return',
      for_loop: 'For loop',
      while_loop: 'While loop',
      if_statement: 'If statement',
      expression: 'Expression',
    };
    return map[s.type] || s.type;
  }

  function startAutoRun() {
    if (!isParsed && !parseCode()) return;

    isRunning = true;
    btnRun.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
      <span>Pause</span>`;

    (function step() {
      if (!isRunning || interpreter.done) {
        if (interpreter.done) {
          viz.setStatus('Execution complete', 'done');
          finishExecution();
        }
        return;
      }
      executeNextStep();
      autoRunTimer = setTimeout(step, speed);
    })();
  }

  function stopAutoRun() {
    isRunning = false;
    if (autoRunTimer) { clearTimeout(autoRunTimer); autoRunTimer = null; }
    btnRun.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
      <span>Run</span>`;
    if (isParsed && !interpreter.done) {
      viz.setStatus('Paused — click Step or Run to continue', 'running');
    }
  }

  function finishExecution() {
    stopAutoRun();
    isParsed = true;
  }

  function resetState() {
    stopAutoRun();
    interpreter.reset();
    isParsed = false;
    isRunning = false;
    executedLinesList = [];
    editor.readOnly = false;
    editor.style.opacity = '1';
    viz.resetAll();
  }

  // --- Touch: prevent double-tap zoom on action buttons ---
  [btnRun, btnStep, btnReset].forEach(btn => {
    btn.addEventListener('touchend', (e) => {
      e.preventDefault();
      btn.click();
    });
  });

  // --- Keyboard shortcuts ---
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      isRunning ? stopAutoRun() : startAutoRun();
    }
    if (e.key === 'F10') {
      e.preventDefault();
      if (isRunning) stopAutoRun();
      if (!isParsed) parseCode();
      executeNextStep();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      resetState();
    }
  });
})();
