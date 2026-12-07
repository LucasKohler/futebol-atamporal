// Leitor YAML mínimo, sem dependências, para os contratos do workflow de deploy.
// Suporta o subconjunto usado por GitHub Actions: mapas e sequências em bloco,
// escalares citados, fluxos [a, b] e {a: b}, escalares de bloco | e > e
// continuação de escalares simples. Âncoras/aliases são rejeitadas com
// diagnóstico explícito para não mascarar um workflow que o harness não entende.

export class YamlError extends Error {
  constructor(message, line, source) {
    super(`${source}:${line}: ${message}`);
    this.name = "YamlError";
    this.line = line;
    this.source = source;
  }
}

export function parseYaml(text, { source = "<yaml>" } = {}) {
  const rawLines = String(text).replace(/\r\n?/g, "\n").split("\n");
  const lines = rawLines.map((raw, index) => {
    if (/^\s*$/.test(raw)) {
      return { blank: true, indent: 0, content: "", line: index + 1, raw };
    }
    const indentMatch = /^ */.exec(raw);
    const indent = indentMatch[0].length;
    const after = raw.slice(indent);
    if (after.startsWith("\t")) {
      throw new YamlError("indentação com tab não é suportada", index + 1, source);
    }
    if (/^\s*#/.test(after)) {
      // Comentários só são ignorados fora de escalares de bloco; dentro de um
      // bloco `|`/`>` a linha é conteúdo literal e é preservada.
      return { blank: false, comment: true, indent, content: after, line: index + 1, raw };
    }
    if (/^(---|\.\.\.)\s*$/.test(after)) {
      return { blank: true, marker: true, indent, content: after, line: index + 1, raw };
    }
    return { blank: false, indent, content: after, line: index + 1, raw };
  });

  const state = { lines, source };
  const [value, index] = parseBlock(state, 0, firstIndent(state));
  const rest = nextContent(state, index);
  if (rest) {
    throw new YamlError("conteúdo inesperado após o bloco raiz", rest.line, source);
  }
  return value;
}

function firstIndent(state) {
  const entry = nextContent(state, 0);
  return entry ? entry.indent : 0;
}

function nextContent(state, index) {
  for (let i = index; i < state.lines.length; i++) {
    if (!state.lines[i].blank && !state.lines[i].comment) return state.lines[i];
  }
  return null;
}

function nextContentIndex(state, index) {
  for (let i = index; i < state.lines.length; i++) {
    if (!state.lines[i].blank && !state.lines[i].comment) return i;
  }
  return state.lines.length;
}

function parseBlock(state, index, indent) {
  const start = nextContentIndex(state, index);
  const first = state.lines[start];
  if (!first) return [null, state.lines.length];
  if (first.indent < indent) return [null, start];
  if (first.indent > indent) {
    throw new YamlError("indentação inesperada", first.line, state.source);
  }
  if (isSequenceItem(first)) return parseSequence(state, start, indent);
  return parseMapping(state, start, indent);
}

function isSequenceItem(line) {
  return line.content === "-" || line.content.startsWith("- ");
}

function parseMapping(state, index, indent) {
  const result = {};
  let i = index;
  while (i < state.lines.length) {
    const line = state.lines[i];
    if (line.blank || line.comment) {
      i++;
      continue;
    }
    if (line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlError("indentação inesperada no mapa", line.line, state.source);
    }
    if (isSequenceItem(line)) break;

    const colon = findMappingColon(line.content);
    if (colon < 0) {
      throw new YamlError(`esperava "chave: valor", veio "${line.content.trim()}"`, line.line, state.source);
    }
    if (line.content.slice(0, colon).trim().startsWith("<<")) {
      throw new YamlError("chaves de merge YAML não são suportadas", line.line, state.source);
    }
    const key = parseKey(line.content.slice(0, colon), line.line, state.source);
    if (Object.hasOwn(result, key)) {
      throw new YamlError(`chave duplicada "${key}"`, line.line, state.source);
    }
    const restRaw = line.content.slice(colon + 1);
    const rest = stripComment(restRaw).trim();
    i++;

    if (rest === "") {
      const nextIndex = nextContentIndex(state, i);
      const next = state.lines[nextIndex];
      if (next && next.indent > indent) {
        const [child, after] = parseBlock(state, nextIndex, next.indent);
        result[key] = child;
        i = after;
      } else {
        result[key] = null;
      }
      continue;
    }

    if (isBlockScalarHeader(rest)) {
      const [child, after] = parseBlockScalar(state, i, indent, rest, line.line);
      result[key] = child;
      i = after;
      continue;
    }

    if (rest.startsWith("&") || rest.startsWith("*")) {
      throw new YamlError("âncoras e aliases YAML não são suportados", line.line, state.source);
    }

    // Continuação de escalar simples: linhas mais indentadas que não iniciam
    // outro mapa nem outra sequência.
    let valueText = rest;
    let continuationIndex = nextContentIndex(state, i);
    while (continuationIndex < state.lines.length) {
      const next = state.lines[continuationIndex];
      if (next.indent <= indent) break;
      if (isSequenceItem(next) || findMappingColon(next.content) >= 0) break;
      valueText += " " + stripComment(next.content).trim();
      i = continuationIndex + 1;
      continuationIndex = nextContentIndex(state, i);
    }
    result[key] = parseScalar(valueText, line.line, state.source);
  }
  return [result, i];
}

function parseSequence(state, index, indent) {
  const result = [];
  let i = index;
  while (i < state.lines.length) {
    const line = state.lines[i];
    if (line.blank || line.comment) {
      i++;
      continue;
    }
    if (line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlError("indentação inesperada na sequência", line.line, state.source);
    }
    if (!isSequenceItem(line)) break;

    const afterDash = line.content.slice(1);
    const spaces = /^ */.exec(afterDash)[0].length;
    const itemIndent = indent + 1 + spaces;
    const itemText = stripComment(afterDash.slice(spaces)).trim();
    i++;

    if (itemText === "") {
      const nextIndex = nextContentIndex(state, i);
      const next = state.lines[nextIndex];
      if (next && next.indent > indent) {
        const [child, after] = parseBlock(state, nextIndex, next.indent);
        result.push(child);
        i = after;
      } else {
        result.push(null);
      }
      continue;
    }

    if (itemText.startsWith("&") || itemText.startsWith("*")) {
      throw new YamlError("âncoras e aliases YAML não são suportados", line.line, state.source);
    }

    if (findMappingColon(itemText) >= 0) {
      // Item de sequência que é um mapa: a primeira chave começa depois do
      // traço e as demais linhas do item ficam mais indentadas que a sequência.
      const sub = [{ blank: false, indent: itemIndent, content: itemText, line: line.line, raw: line.raw }];
      let j = i;
      while (j < state.lines.length) {
        const next = state.lines[j];
        if (next.blank) {
          sub.push(next);
          j++;
          continue;
        }
        if (next.comment) {
          sub.push(next);
          j++;
          continue;
        }
        if (next.indent <= indent) break;
        sub.push(next);
        j++;
      }
      const subState = { lines: sub, source: state.source };
      const [child, consumed] = parseBlock(subState, 0, itemIndent);
      const leftover = nextContent(subState, consumed);
      if (leftover) {
        throw new YamlError("não foi possível consumir o item de sequência", leftover.line, state.source);
      }
      result.push(child);
      i = j;
      continue;
    }

    if (isSequenceItem({ content: itemText })) {
      // "- - a" produz uma sequência aninhada no mesmo nível textual.
      const sub = [{ blank: false, indent: itemIndent, content: itemText, line: line.line, raw: line.raw }];
      let j = i;
      while (j < state.lines.length) {
        const next = state.lines[j];
        if (next.blank) {
          sub.push(next);
          j++;
          continue;
        }
        if (next.indent <= indent) break;
        sub.push(next);
        j++;
      }
      const subState = { lines: sub, source: state.source };
      const [child] = parseSequence(subState, 0, itemIndent);
      result.push(child);
      i = j;
      continue;
    }

    result.push(parseScalar(itemText, line.line, state.source));
  }
  return [result, i];
}

function isBlockScalarHeader(text) {
  return /^[|>][0-9+-]*\s*(#.*)?$/.test(text);
}

function parseBlockScalar(state, index, parentIndent, header, headerLine) {
  const folded = header.startsWith(">");
  const chomp = header.includes("-") ? "strip" : header.includes("+") ? "keep" : "clip";
  const indicatorMatch = /[|>]([0-9])/.exec(header);
  const explicit = indicatorMatch ? Number(indicatorMatch[1]) : null;

  let contentIndent = explicit ? parentIndent + explicit : null;
  let i = index;
  const consumed = [];
  while (i < state.lines.length) {
    const line = state.lines[i];
    if (!line.blank && line.indent <= parentIndent) break;
    if (!line.blank && contentIndent === null) contentIndent = line.indent;
    if (!line.blank && contentIndent !== null && line.indent < contentIndent) {
      throw new YamlError("indentação inconsistente no escalar de bloco", line.line, state.source);
    }
    consumed.push(line);
    i++;
  }

  const rendered = consumed.map((line) => {
    if (line.blank) return "";
    return line.raw.slice(Math.min(contentIndent ?? line.indent, line.indent));
  });
  let trailingBlanks = 0;
  for (let index = consumed.length - 1; index >= 0 && consumed[index].blank; index--) trailingBlanks++;
  // Remove linhas em branco finais para aplicar o chomping.
  while (rendered.length && rendered[rendered.length - 1] === "") rendered.pop();

  let value;
  if (folded) {
    let out = "";
    let paragraphHasContent = false;
    let pendingBreak = false;
    for (const item of rendered) {
      if (item === "") {
        if (paragraphHasContent) {
          pendingBreak = true;
          paragraphHasContent = false;
        } else {
          out += "\n";
        }
        continue;
      }
      const trimmed = item.trim();
      if (pendingBreak) {
        out += "\n";
        pendingBreak = false;
      } else if (paragraphHasContent) {
        out += " ";
      }
      out += trimmed;
      paragraphHasContent = true;
    }
    value = out;
  } else {
    value = rendered.join("\n");
  }

  if (chomp === "clip" && value !== "") value += "\n";
  if (chomp === "keep") value += "\n".repeat(trailingBlanks + 1);
  if (chomp === "strip") value = value.replace(/\n+$/, "");
  return [value, i];
}

function findMappingColon(text) {
  let quote = null;
  let flowDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote === "'") {
      if (char === "'" && text[i + 1] === "'") i++;
      else if (char === "'") quote = null;
      continue;
    }
    if (quote === '"') {
      if (char === "\\") i++;
      else if (char === '"') quote = null;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (char === "[" || char === "{") flowDepth++;
    else if (char === "]" || char === "}") flowDepth = Math.max(0, flowDepth - 1);
    else if (char === ":" && flowDepth === 0) {
      const next = text[i + 1];
      if (next === undefined || next === " " || next === "\t") return i;
    }
  }
  return -1;
}

function stripComment(text) {
  let quote = null;
  let flowDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote === "'") {
      if (char === "'" && text[i + 1] === "'") i++;
      else if (char === "'") quote = null;
      continue;
    }
    if (quote === '"') {
      if (char === "\\") i++;
      else if (char === '"') quote = null;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (char === "[" || char === "{") flowDepth++;
    else if (char === "]" || char === "}") flowDepth = Math.max(0, flowDepth - 1);
    else if (char === "#" && flowDepth === 0 && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i);
    }
  }
  return text;
}

function parseKey(text, line, source) {
  const key = text.trim();
  if (key.startsWith("'") || key.startsWith('"')) {
    const value = parseScalar(key, line, source);
    return String(value);
  }
  if (key === "") throw new YamlError("chave vazia", line, source);
  if (key.startsWith("&") || key.startsWith("*")) {
    throw new YamlError("âncoras e aliases YAML não são suportados", line, source);
  }
  return key;
}

function parseScalar(text, line, source) {
  const value = text.trim();
  if (value === "") return "";
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) {
      throw new YamlError("string com aspas simples não terminada", line, source);
    }
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.startsWith('"')) {
    if (!value.endsWith('"') || value.length < 2) {
      throw new YamlError("string com aspas duplas não terminada", line, source);
    }
    const inner = value.slice(1, -1);
    try {
      return JSON.parse('"' + inner.replace(/\\'/g, "'") + '"');
    } catch {
      return inner.replace(/\\"/g, '"').replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\\\/g, "\\");
    }
  }
  if (value.startsWith("[") || value.startsWith("{")) {
    const [parsed, consumed] = parseFlow(value, 0, line, source);
    if (value.slice(consumed).trim() !== "") {
      throw new YamlError("conteúdo extra após fluxo YAML", line, source);
    }
    return parsed;
  }
  if (/^(true|True|TRUE)$/.test(value)) return true;
  if (/^(false|False|FALSE)$/.test(value)) return false;
  if (/^(null|Null|NULL|~)$/.test(value)) return null;
  if (/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value)) return Number(value);
  if (value.startsWith("!")) {
    // Tag YAML explícita: remove o prefixo e lê o restante.
    return parseScalar(value.replace(/^!\S+\s*/, ""), line, source);
  }
  return value;
}

function parseFlow(text, start, line, source) {
  let i = start;
  const skipSpaces = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };
  skipSpaces();
  const opener = text[i];
  if (opener === "[") {
    const result = [];
    i++;
    skipSpaces();
    if (text[i] === "]") return [result, i + 1];
    while (i < text.length) {
      const [item, consumed] = parseFlowValue(text, i, line, source);
      result.push(item);
      i = consumed;
      skipSpaces();
      if (text[i] === ",") {
        i++;
        skipSpaces();
        continue;
      }
      if (text[i] === "]") return [result, i + 1];
      throw new YamlError("fluxo de sequência inválido", line, source);
    }
    throw new YamlError("fluxo de sequência não terminado", line, source);
  }
  if (opener === "{") {
    const result = {};
    i++;
    skipSpaces();
    if (text[i] === "}") return [result, i + 1];
    while (i < text.length) {
      const keyStart = i;
      let quote = null;
      while (i < text.length) {
        const char = text[i];
        if (quote === "'" && char === "'") quote = null;
        else if (quote === '"' && char === '"') quote = null;
        else if (!quote && (char === "'" || char === '"')) quote = char;
        else if (!quote && char === ":") break;
        i++;
      }
      if (i >= text.length) throw new YamlError("fluxo de mapa não terminado", line, source);
      const key = parseKey(text.slice(keyStart, i), line, source);
      i++;
      const [value, consumed] = parseFlowValue(text, i, line, source);
      result[key] = value;
      i = consumed;
      skipSpaces();
      if (text[i] === ",") {
        i++;
        skipSpaces();
        continue;
      }
      if (text[i] === "}") return [result, i + 1];
      throw new YamlError("fluxo de mapa inválido", line, source);
    }
    throw new YamlError("fluxo de mapa não terminado", line, source);
  }
  return parseFlowValue(text, i, line, source);
}

function parseFlowValue(text, start, line, source) {
  let i = start;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (text[i] === "[") return parseFlow(text, i, line, source);
  if (text[i] === "{") return parseFlow(text, i, line, source);
  if (text[i] === "'" || text[i] === '"') {
    const quote = text[i];
    const begin = i;
    i++;
    while (i < text.length) {
      if (quote === "'" && text[i] === "'" && text[i + 1] === "'") {
        i += 2;
        continue;
      }
      if (quote === "'" && text[i] === "'") {
        i++;
        return [parseScalar(text.slice(begin, i), line, source), i];
      }
      if (quote === '"' && text[i] === "\\") {
        i += 2;
        continue;
      }
      if (quote === '"' && text[i] === '"') {
        i++;
        return [parseScalar(text.slice(begin, i), line, source), i];
      }
      i++;
    }
    throw new YamlError("string de fluxo não terminada", line, source);
  }
  const begin = i;
  while (i < text.length && !/[,\]}]/.test(text[i])) i++;
  return [parseScalar(text.slice(begin, i), line, source), i];
}
