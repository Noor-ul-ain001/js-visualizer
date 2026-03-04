/**
 * Mini JavaScript Interpreter
 * Parses and executes JS code step-by-step for visualization.
 */
class Interpreter {
  constructor() {
    this.reset();
  }

  reset() {
    this.steps = [];
    this.currentStep = -1;
    this.callStack = [];
    this.scopes = [{ name: 'Global', vars: {} }];
    this.consoleOutput = [];
    this.functions = {};
    this.executedLines = new Set();
    this.error = null;
    this.done = false;
  }

  /**
   * Parse source code into executable steps.
   */
  parse(source) {
    this.reset();
    this.source = source;
    this.lines = source.split('\n');

    try {
      this._buildSteps(this.lines, 0, 'Global');
    } catch (e) {
      this.error = e.message;
    }

    return this.steps;
  }

  _buildSteps(lines, startLine, context) {
    let i = 0;
    while (i < lines.length) {
      const rawLine = lines[i];
      const line = rawLine.trim();
      const lineNum = startLine + i;

      if (line === '' || line.startsWith('//')) {
        i++;
        continue;
      }

      // Function declaration
      const funcMatch = line.match(/^function\s+(\w+)\s*\(([^)]*)\)\s*\{?\s*$/);
      if (funcMatch) {
        const funcName = funcMatch[1];
        const params = funcMatch[2].split(',').map(p => p.trim()).filter(Boolean);
        // Find the closing brace
        let braceCount = (line.includes('{') ? 1 : 0);
        let bodyLines = [];
        let j = i + 1;

        if (!line.includes('{')) {
          // Next line might have the brace
          if (j < lines.length && lines[j].trim() === '{') {
            braceCount = 1;
            j++;
          }
        }

        while (j < lines.length && braceCount > 0) {
          const l = lines[j];
          for (const ch of l) {
            if (ch === '{') braceCount++;
            if (ch === '}') braceCount--;
          }
          if (braceCount > 0) {
            bodyLines.push(l);
          }
          j++;
        }

        this.steps.push({
          type: 'func_declare',
          name: funcName,
          params,
          bodyLines,
          bodyStart: lineNum + 1,
          line: lineNum,
          raw: rawLine,
        });

        this.functions[funcName] = {
          name: funcName,
          params,
          bodyLines,
          bodyStart: lineNum + 1,
        };

        i = j;
        continue;
      }

      // Variable declaration: let/const/var
      const varMatch = line.match(/^(let|const|var)\s+(\w+)\s*=\s*(.+?)\s*;?\s*$/);
      if (varMatch) {
        this.steps.push({
          type: 'var_declare',
          keyword: varMatch[1],
          name: varMatch[2],
          expression: varMatch[3],
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // Variable declaration without assignment
      const varDeclOnly = line.match(/^(let|const|var)\s+(\w+)\s*;?\s*$/);
      if (varDeclOnly) {
        this.steps.push({
          type: 'var_declare',
          keyword: varDeclOnly[1],
          name: varDeclOnly[2],
          expression: 'undefined',
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // Variable reassignment
      const reassignMatch = line.match(/^(\w+)\s*=\s*(.+?)\s*;?\s*$/);
      if (reassignMatch && !line.startsWith('function') && !line.startsWith('if') && !line.startsWith('for') && !line.startsWith('while') && !line.startsWith('return')) {
        this.steps.push({
          type: 'var_assign',
          name: reassignMatch[1],
          expression: reassignMatch[2],
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // Increment/decrement
      const incMatch = line.match(/^(\w+)\s*(\+\+|--)\s*;?\s*$/);
      if (incMatch) {
        const op = incMatch[2] === '++' ? '+' : '-';
        this.steps.push({
          type: 'var_assign',
          name: incMatch[1],
          expression: `${incMatch[1]} ${op} 1`,
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // Compound assignment (+=, -=, *=, /=)
      const compoundMatch = line.match(/^(\w+)\s*(\+=|-=|\*=|\/=|%=)\s*(.+?)\s*;?\s*$/);
      if (compoundMatch) {
        const opMap = { '+=': '+', '-=': '-', '*=': '*', '/=': '/', '%=': '%' };
        this.steps.push({
          type: 'var_assign',
          name: compoundMatch[1],
          expression: `${compoundMatch[1]} ${opMap[compoundMatch[2]]} (${compoundMatch[3]})`,
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // console.log
      const consoleMatch = line.match(/^console\.(log|warn|error|info)\s*\((.+)\)\s*;?\s*$/);
      if (consoleMatch) {
        this.steps.push({
          type: 'console',
          method: consoleMatch[1],
          expression: consoleMatch[2],
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // Return statement
      const returnMatch = line.match(/^return\s*(.*?)\s*;?\s*$/);
      if (returnMatch) {
        this.steps.push({
          type: 'return',
          expression: returnMatch[1] || 'undefined',
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // For loop
      const forMatch = line.match(/^for\s*\((.+?);(.+?);(.+?)\)\s*\{?\s*$/);
      if (forMatch) {
        let braceCount = line.includes('{') ? 1 : 0;
        let bodyLines = [];
        let j = i + 1;
        if (!line.includes('{') && j < lines.length && lines[j].trim() === '{') {
          braceCount = 1;
          j++;
        }
        while (j < lines.length && braceCount > 0) {
          const l = lines[j];
          for (const ch of l) {
            if (ch === '{') braceCount++;
            if (ch === '}') braceCount--;
          }
          if (braceCount > 0) bodyLines.push(l);
          j++;
        }
        this.steps.push({
          type: 'for_loop',
          init: forMatch[1].trim(),
          condition: forMatch[2].trim(),
          update: forMatch[3].trim(),
          bodyLines,
          bodyStart: lineNum + 1,
          line: lineNum,
          raw: rawLine,
        });
        i = j;
        continue;
      }

      // While loop
      const whileMatch = line.match(/^while\s*\((.+?)\)\s*\{?\s*$/);
      if (whileMatch) {
        let braceCount = line.includes('{') ? 1 : 0;
        let bodyLines = [];
        let j = i + 1;
        if (!line.includes('{') && j < lines.length && lines[j].trim() === '{') {
          braceCount = 1;
          j++;
        }
        while (j < lines.length && braceCount > 0) {
          const l = lines[j];
          for (const ch of l) {
            if (ch === '{') braceCount++;
            if (ch === '}') braceCount--;
          }
          if (braceCount > 0) bodyLines.push(l);
          j++;
        }
        this.steps.push({
          type: 'while_loop',
          condition: whileMatch[1].trim(),
          bodyLines,
          bodyStart: lineNum + 1,
          line: lineNum,
          raw: rawLine,
        });
        i = j;
        continue;
      }

      // If statement
      const ifMatch = line.match(/^if\s*\((.+?)\)\s*\{?\s*$/);
      if (ifMatch) {
        let braceCount = line.includes('{') ? 1 : 0;
        let bodyLines = [];
        let j = i + 1;
        if (!line.includes('{') && j < lines.length && lines[j].trim() === '{') {
          braceCount = 1;
          j++;
        }
        while (j < lines.length && braceCount > 0) {
          const l = lines[j];
          for (const ch of l) {
            if (ch === '{') braceCount++;
            if (ch === '}') braceCount--;
          }
          if (braceCount > 0) bodyLines.push(l);
          j++;
        }

        // Check for else
        let elseBodyLines = [];
        let elseStart = lineNum + bodyLines.length + 2;
        if (j < lines.length) {
          const elseLine = lines[j].trim();
          if (elseLine.match(/^}\s*else\s*\{?$/) || elseLine.match(/^else\s*\{?$/)) {
            braceCount = elseLine.includes('{') ? 1 : 0;
            j++;
            if (braceCount === 0 && j < lines.length && lines[j].trim() === '{') {
              braceCount = 1;
              j++;
            }
            while (j < lines.length && braceCount > 0) {
              const l = lines[j];
              for (const ch of l) {
                if (ch === '{') braceCount++;
                if (ch === '}') braceCount--;
              }
              if (braceCount > 0) elseBodyLines.push(l);
              j++;
            }
          }
        }

        this.steps.push({
          type: 'if_statement',
          condition: ifMatch[1].trim(),
          bodyLines,
          bodyStart: lineNum + 1,
          elseBodyLines,
          elseStart,
          line: lineNum,
          raw: rawLine,
        });
        i = j;
        continue;
      }

      // Standalone function call (including method chaining)
      const callMatch = line.match(/^(\w+)\s*\((.*)?\)\s*;?\s*$/);
      if (callMatch) {
        this.steps.push({
          type: 'func_call',
          name: callMatch[1],
          argsExpression: callMatch[2] || '',
          line: lineNum,
          raw: rawLine,
        });
        i++;
        continue;
      }

      // Fallback: treat as expression
      this.steps.push({
        type: 'expression',
        expression: line.replace(/;$/, ''),
        line: lineNum,
        raw: rawLine,
      });
      i++;
    }
  }

  /**
   * Evaluate an expression in the current scope.
   */
  evaluate(expr) {
    if (expr === 'undefined') return undefined;
    if (expr === 'null') return null;
    if (expr === 'true') return true;
    if (expr === 'false') return false;

    // Number
    if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);

    // String literal
    if (/^(['"`]).*\1$/.test(expr)) return expr.slice(1, -1);

    // Array literal
    if (expr.startsWith('[') && expr.endsWith(']')) {
      const inner = expr.slice(1, -1).trim();
      if (inner === '') return [];
      const items = this._splitArgs(inner);
      return items.map(item => this.evaluate(item.trim()));
    }

    // Object literal
    if (expr.startsWith('{') && expr.endsWith('}')) {
      const inner = expr.slice(1, -1).trim();
      if (inner === '') return {};
      const obj = {};
      const pairs = this._splitArgs(inner);
      for (const pair of pairs) {
        const colonIdx = pair.indexOf(':');
        if (colonIdx !== -1) {
          const key = pair.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
          const val = pair.slice(colonIdx + 1).trim();
          obj[key] = this.evaluate(val);
        }
      }
      return obj;
    }

    // Variable lookup
    if (/^\w+$/.test(expr)) {
      return this._lookupVar(expr);
    }

    // Property access (e.g., str.length)
    const propMatch = expr.match(/^(\w+)\.(\w+)$/);
    if (propMatch) {
      const obj = this._lookupVar(propMatch[1]);
      if (obj !== undefined && obj !== null) {
        return obj[propMatch[2]];
      }
      return undefined;
    }

    // Method call (e.g., str.toUpperCase())
    const methodMatch = expr.match(/^(\w+)\.(\w+)\(([^)]*)\)$/);
    if (methodMatch) {
      const obj = this._lookupVar(methodMatch[1]);
      if (obj !== undefined && obj !== null && typeof obj[methodMatch[2]] === 'function') {
        const args = methodMatch[3]
          ? this._splitArgs(methodMatch[3]).map(a => this.evaluate(a.trim()))
          : [];
        return obj[methodMatch[2]](...args);
      }
      return undefined;
    }

    // Function call in expression
    const funcCallMatch = expr.match(/^(\w+)\s*\((.*)?\)$/);
    if (funcCallMatch) {
      const funcName = funcCallMatch[1];
      const argsStr = funcCallMatch[2] || '';

      // Built-in functions
      if (['parseInt', 'parseFloat', 'Number', 'String', 'Boolean', 'Math', 'isNaN', 'isFinite'].includes(funcName)) {
        const args = argsStr ? this._splitArgs(argsStr).map(a => this.evaluate(a.trim())) : [];
        try {
          const builtins = { parseInt, parseFloat, Number, String, Boolean, isNaN, isFinite };
          return builtins[funcName](...args);
        } catch { return undefined; }
      }

      // User-defined function
      const func = this.functions[funcName];
      if (func) {
        return this._executeFunction(func, argsStr);
      }
      return undefined;
    }

    // Ternary operator
    const ternaryMatch = expr.match(/^(.+?)\s*\?\s*(.+?)\s*:\s*(.+)$/);
    if (ternaryMatch) {
      const cond = this.evaluate(ternaryMatch[1].trim());
      return cond ? this.evaluate(ternaryMatch[2].trim()) : this.evaluate(ternaryMatch[3].trim());
    }

    // typeof
    const typeofMatch = expr.match(/^typeof\s+(.+)$/);
    if (typeofMatch) {
      try {
        return typeof this.evaluate(typeofMatch[1].trim());
      } catch { return 'undefined'; }
    }

    // Binary operations - handle carefully for operator precedence
    const result = this._evaluateBinaryExpr(expr);
    if (result !== undefined) return result;

    // Unary negation
    if (expr.startsWith('!')) {
      return !this.evaluate(expr.slice(1).trim());
    }

    // Template-like string concatenation (already handled by binary ops above)
    return undefined;
  }

  _evaluateBinaryExpr(expr) {
    // Try operators from lowest to highest precedence
    const operatorGroups = [
      ['||'],
      ['&&'],
      ['===', '!==', '==', '!='],
      ['>=', '<=', '>', '<'],
      ['+', '-'],
      ['*', '/', '%'],
    ];

    for (const ops of operatorGroups) {
      for (const op of ops) {
        const idx = this._findOperator(expr, op);
        if (idx !== -1) {
          const left = expr.slice(0, idx).trim();
          const right = expr.slice(idx + op.length).trim();
          if (left === '' || right === '') continue;
          const lVal = this.evaluate(left);
          const rVal = this.evaluate(right);
          switch (op) {
            case '+': return lVal + rVal;
            case '-': return lVal - rVal;
            case '*': return lVal * rVal;
            case '/': return rVal !== 0 ? lVal / rVal : NaN;
            case '%': return lVal % rVal;
            case '===': return lVal === rVal;
            case '!==': return lVal !== rVal;
            case '==': return lVal == rVal;
            case '!=': return lVal != rVal;
            case '>': return lVal > rVal;
            case '<': return lVal < rVal;
            case '>=': return lVal >= rVal;
            case '<=': return lVal <= rVal;
            case '&&': return lVal && rVal;
            case '||': return lVal || rVal;
          }
        }
      }
    }
    return undefined;
  }

  /**
   * Find the rightmost occurrence of an operator outside strings and parens.
   */
  _findOperator(expr, op) {
    let parenDepth = 0;
    let bracketDepth = 0;
    let inString = null;
    let lastFound = -1;

    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];

      if (inString) {
        if (ch === inString && expr[i - 1] !== '\\') inString = null;
        continue;
      }

      if (ch === '"' || ch === "'" || ch === '`') { inString = ch; continue; }
      if (ch === '(') { parenDepth++; continue; }
      if (ch === ')') { parenDepth--; continue; }
      if (ch === '[') { bracketDepth++; continue; }
      if (ch === ']') { bracketDepth--; continue; }

      if (parenDepth === 0 && bracketDepth === 0) {
        if (expr.slice(i, i + op.length) === op) {
          // Make sure we don't match a longer operator
          // e.g., don't match '=' inside '==', '===', '!=', etc.
          if (op === '=' && (expr[i - 1] === '!' || expr[i - 1] === '=' || expr[i - 1] === '<' || expr[i - 1] === '>')) continue;
          if (op === '=' && expr[i + 1] === '=') continue;
          if (op === '==' && expr[i + 2] === '=') continue;
          if (op === '!=' && expr[i + 2] === '=') continue;
          // For + and -, make sure it's not inside ++ or --
          if ((op === '+' && expr[i + 1] === '+') || (op === '-' && expr[i + 1] === '-')) continue;
          if ((op === '+' && expr[i - 1] === '+') || (op === '-' && expr[i - 1] === '-')) continue;
          lastFound = i;
        }
      }
    }

    return lastFound;
  }

  _splitArgs(str) {
    const args = [];
    let current = '';
    let depth = 0;
    let inString = null;

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inString) {
        current += ch;
        if (ch === inString && str[i - 1] !== '\\') inString = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inString = ch;
        current += ch;
        continue;
      }
      if (ch === '(' || ch === '[' || ch === '{') { depth++; current += ch; continue; }
      if (ch === ')' || ch === ']' || ch === '}') { depth--; current += ch; continue; }
      if (ch === ',' && depth === 0) {
        args.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }
    if (current.trim()) args.push(current.trim());
    return args;
  }

  _lookupVar(name) {
    // Search from innermost scope outward
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (name in this.scopes[i].vars) {
        return this.scopes[i].vars[name];
      }
    }
    // Check functions
    if (name in this.functions) {
      return `[Function: ${name}]`;
    }
    // Built-in constants
    if (name === 'Math') return Math;
    if (name === 'Infinity') return Infinity;
    if (name === 'NaN') return NaN;
    return undefined;
  }

  _setVar(name, value) {
    // Set in the innermost scope that has it, else current scope
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (name in this.scopes[i].vars) {
        this.scopes[i].vars[name] = value;
        return;
      }
    }
    this.scopes[this.scopes.length - 1].vars[name] = value;
  }

  _currentScope() {
    return this.scopes[this.scopes.length - 1];
  }

  _executeFunction(func, argsStr) {
    const args = argsStr ? this._splitArgs(argsStr).map(a => this.evaluate(a.trim())) : [];

    // Push scope
    const scope = { name: func.name, vars: {} };
    func.params.forEach((p, i) => {
      scope.vars[p] = i < args.length ? args[i] : undefined;
    });
    this.scopes.push(scope);
    this.callStack.push({ name: func.name, line: func.bodyStart });

    // Parse and execute body lines
    const bodySteps = [];
    const prevSteps = this.steps;
    const prevCurrent = this.currentStep;
    this.steps = bodySteps;
    this._buildSteps(func.bodyLines, func.bodyStart, func.name);
    this.steps = prevSteps;
    this.currentStep = prevCurrent;

    let returnValue = undefined;
    for (const step of bodySteps) {
      const result = this._executeStep(step);
      if (result && result.__isReturn) {
        returnValue = result.value;
        break;
      }
    }

    // Pop scope
    this.scopes.pop();
    this.callStack.pop();

    return returnValue;
  }

  /**
   * Execute a single step and return the state snapshot.
   */
  _executeStep(step) {
    this.executedLines.add(step.line);

    switch (step.type) {
      case 'var_declare': {
        const value = this.evaluate(step.expression);
        this._currentScope().vars[step.name] = value;
        return { variable: step.name, value, action: 'created' };
      }

      case 'var_assign': {
        const value = this.evaluate(step.expression);
        this._setVar(step.name, value);
        return { variable: step.name, value, action: 'updated' };
      }

      case 'func_declare': {
        this.functions[step.name] = {
          name: step.name,
          params: step.params,
          bodyLines: step.bodyLines,
          bodyStart: step.bodyStart,
        };
        this._currentScope().vars[step.name] = `[Function: ${step.name}]`;
        return { variable: step.name, value: `[Function: ${step.name}]`, action: 'created' };
      }

      case 'console': {
        const args = this._splitArgs(step.expression).map(a => this.evaluate(a.trim()));
        const text = args.map(a => this._formatValue(a)).join(' ');
        this.consoleOutput.push({ method: step.method, text });
        return { console: true, method: step.method, text };
      }

      case 'return': {
        const value = this.evaluate(step.expression);
        return { __isReturn: true, value };
      }

      case 'func_call': {
        const func = this.functions[step.name];
        if (func) {
          const result = this._executeFunction(func, step.argsExpression);
          return { functionCall: step.name, result };
        }
        return {};
      }

      case 'for_loop': {
        // Execute init
        const initMatch = step.init.match(/^(?:let|var|const)\s+(\w+)\s*=\s*(.+)$/);
        if (initMatch) {
          this._currentScope().vars[initMatch[1]] = this.evaluate(initMatch[2].trim());
        } else {
          const assignMatch = step.init.match(/^(\w+)\s*=\s*(.+)$/);
          if (assignMatch) {
            this._setVar(assignMatch[1], this.evaluate(assignMatch[2].trim()));
          }
        }

        let loopCount = 0;
        const maxIterations = 1000;
        while (this.evaluate(step.condition) && loopCount < maxIterations) {
          // Execute body
          const bodySteps = [];
          const prev = this.steps;
          const prevC = this.currentStep;
          this.steps = bodySteps;
          this._buildSteps(step.bodyLines, step.bodyStart, 'for-body');
          this.steps = prev;
          this.currentStep = prevC;

          let shouldBreak = false;
          for (const bs of bodySteps) {
            const result = this._executeStep(bs);
            if (result && result.__isReturn) return result;
          }

          // Execute update
          const upMatch = step.update.match(/^(\w+)(\+\+|--)$/);
          if (upMatch) {
            const cur = this._lookupVar(upMatch[1]);
            this._setVar(upMatch[1], upMatch[2] === '++' ? cur + 1 : cur - 1);
          } else {
            const upAssign = step.update.match(/^(\w+)\s*=\s*(.+)$/);
            if (upAssign) {
              this._setVar(upAssign[1], this.evaluate(upAssign[2].trim()));
            } else {
              const upCompound = step.update.match(/^(\w+)\s*(\+=|-=)\s*(.+)$/);
              if (upCompound) {
                const cur = this._lookupVar(upCompound[1]);
                const opVal = this.evaluate(upCompound[3].trim());
                this._setVar(upCompound[1], upCompound[2] === '+=' ? cur + opVal : cur - opVal);
              }
            }
          }
          loopCount++;
        }
        return { loop: 'for', iterations: loopCount };
      }

      case 'while_loop': {
        let loopCount = 0;
        const maxIterations = 1000;
        while (this.evaluate(step.condition) && loopCount < maxIterations) {
          const bodySteps = [];
          const prev = this.steps;
          const prevC = this.currentStep;
          this.steps = bodySteps;
          this._buildSteps(step.bodyLines, step.bodyStart, 'while-body');
          this.steps = prev;
          this.currentStep = prevC;

          for (const bs of bodySteps) {
            const result = this._executeStep(bs);
            if (result && result.__isReturn) return result;
          }
          loopCount++;
        }
        return { loop: 'while', iterations: loopCount };
      }

      case 'if_statement': {
        const cond = this.evaluate(step.condition);
        const branch = cond ? step.bodyLines : step.elseBodyLines;
        const branchStart = cond ? step.bodyStart : step.elseStart;

        if (branch && branch.length > 0) {
          const bodySteps = [];
          const prev = this.steps;
          const prevC = this.currentStep;
          this.steps = bodySteps;
          this._buildSteps(branch, branchStart, 'if-body');
          this.steps = prev;
          this.currentStep = prevC;

          for (const bs of bodySteps) {
            const result = this._executeStep(bs);
            if (result && result.__isReturn) return result;
          }
        }
        return { condition: cond };
      }

      case 'expression': {
        this.evaluate(step.expression);
        return {};
      }

      default:
        return {};
    }
  }

  _formatValue(val) {
    if (val === undefined) return 'undefined';
    if (val === null) return 'null';
    if (typeof val === 'string') return val;
    if (typeof val === 'object') {
      try { return JSON.stringify(val); } catch { return String(val); }
    }
    return String(val);
  }

  /**
   * Execute the next step and return a snapshot of the state.
   */
  executeNextStep() {
    if (this.done || this.error) return null;

    this.currentStep++;
    if (this.currentStep >= this.steps.length) {
      this.done = true;
      return { done: true };
    }

    const step = this.steps[this.currentStep];

    // Save state before
    const prevScopes = JSON.parse(JSON.stringify(
      this.scopes.map(s => ({ name: s.name, vars: { ...s.vars } }))
    ));
    const prevCallStack = [...this.callStack];
    const prevConsoleLen = this.consoleOutput.length;

    let stepResult;
    try {
      stepResult = this._executeStep(step);
    } catch (e) {
      this.error = `Line ${step.line + 1}: ${e.message}`;
      return {
        error: this.error,
        line: step.line,
        step: this.currentStep,
      };
    }

    // Build snapshot
    const snapshot = {
      line: step.line,
      step: this.currentStep,
      type: step.type,
      raw: step.raw,
      scopes: this.scopes.map(s => ({ name: s.name, vars: { ...s.vars } })),
      callStack: [...this.callStack],
      newConsole: this.consoleOutput.slice(prevConsoleLen),
      executedLines: new Set(this.executedLines),
      result: stepResult,
      done: this.currentStep >= this.steps.length - 1,
    };

    if (this.currentStep >= this.steps.length - 1) {
      this.done = true;
    }

    return snapshot;
  }

  /**
   * Execute all steps and return snapshots.
   */
  executeAll() {
    const snapshots = [];
    while (!this.done && !this.error) {
      const snap = this.executeNextStep();
      if (snap) snapshots.push(snap);
    }
    return snapshots;
  }
}
