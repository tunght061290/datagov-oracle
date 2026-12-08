function removeSemicolonsOutsideQuotes(sql) {
  let out = "";
  let inSingle = false; // '...'
  let inDouble = false; // "..."
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];

    if (!inDouble && ch === "'") {
      if (inSingle && i + 1 < sql.length && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      out += ch;
      continue;
    }

    if (!inSingle && ch === '"') {
      if (inDouble && i + 1 < sql.length && sql[i + 1] === '"') {
        out += '""';
        i++;
        continue;
      }
      inDouble = !inDouble;
      out += ch;
      continue;
    }

    if (!inSingle && !inDouble && ch === ";") {
      continue;
    }

    out += ch;
  }
  return out;
}


function parseSQLToRows(sql) {

  // ---------- Helpers ---------- //
  function isWordBoundary(s, i) {
    const c = s[i];
    return i < 0 || i >= s.length || /[^A-Z0-9_$#]/.test(c);
  }

  function matchTokenAt(U, i, token) {
    if (i + token.length > U.length) return false;
    if (U.slice(i, i + token.length) !== token) return false;
    return isWordBoundary(U, i - 1) && isWordBoundary(U, i + token.length);
  }

  function findTopLevelClauses(sql) {
    let inSingle = false, inDouble = false;
    let depth = 0;
    const U = sql.toUpperCase();
    const pos = { from: -1, where: -1, group: -1, having: -1, order: -1, end: sql.length };

    for (let i = 0; i < U.length; i++) {
      const ch = U[i];
      const chRaw = sql[i];

      // quote '
      if (!inDouble && chRaw === "'") {
        // Oracle '' escape
        if (inSingle && i + 1 < U.length && sql[i + 1] === "'") { i++; continue; }
        inSingle = !inSingle;
        continue;
      }
      // quote "
      if (!inSingle && chRaw === '"') {
        if (inDouble && i + 1 < U.length && sql[i + 1] === '"') { i++; continue; }
        inDouble = !inDouble;
        continue;
      }

      if (inSingle || inDouble) continue;

      if (chRaw === "(") { depth++; continue; }
      if (chRaw === ")") { depth = Math.max(0, depth - 1); continue; }

      if (depth > 0) continue;

      if (pos.from < 0 && matchTokenAt(U, i, "FROM")) { pos.from = i; continue; }
      if (pos.where < 0 && matchTokenAt(U, i, "WHERE")) { pos.where = i; continue; }
      if (pos.group < 0 && matchTokenAt(U, i, "GROUP BY")) { pos.group = i; continue; }
      if (pos.having < 0 && matchTokenAt(U, i, "HAVING")) { pos.having = i; continue; }
      if (pos.order < 0 && matchTokenAt(U, i, "ORDER BY")) { pos.order = i; continue; }
    }

    const starts = [pos.where, pos.group, pos.having, pos.order].filter(x => x >= 0).sort((a, b) => a - b);
    const afterFrom = starts.length ? starts[0] : pos.end;

    return {
      selectListStart: 0,
      selectListEnd: pos.from >= 0 ? pos.from : pos.end,
      fromStart: pos.from,
      fromEnd: afterFrom,
      whereStart: pos.where,
      whereEnd: [pos.group, pos.having, pos.order, pos.end].filter(x => x >= 0).sort((a, b) => a - b)[0] ?? pos.end,
      groupStart: pos.group,
      groupEnd: [pos.having, pos.order, pos.end].filter(x => x >= 0).sort((a, b) => a - b)[0] ?? pos.end,
      havingStart: pos.having,
      havingEnd: (pos.order >= 0 ? pos.order : pos.end),
      orderStart: pos.order,
      orderEnd: pos.end
    };
  }

  const stripComments = (s) =>
    s.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const normalizeSpaces = (s) => s.replace(/\s+/g, " ").trim();

  function splitByANDTopLevel(expr) {
    const parts = [];
    let depth = 0, last = 0;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      if (depth === 0 && i + 5 <= expr.length && /\sAND\s/i.test(expr.slice(i, i + 5))) {
        parts.push(expr.slice(last, i).trim());
        i += 4; last = i + 1;
      }
    }
    const tail = expr.slice(last).trim();
    if (tail) parts.push(tail);
    return parts;
  }

  // Tách danh sách SELECT theo dấu phẩy top-level, an toàn với (), '...', "..."
  function splitSelectItems(list) {
    const items = [];
    let start = 0;
    let depth = 0;
    let inSingle = false; // '...'
    let inDouble = false; // "..."

    for (let i = 0; i < list.length; i++) {
      const ch = list[i];

      // vào/ra chuỗi đơn ('' trong Oracle là escape)
      if (!inDouble && ch === "'") {
        if (inSingle && i + 1 < list.length && list[i + 1] === "'") {
          i++; // skip escaped ''
          continue;
        }
        inSingle = !inSingle;
        continue;
      }

      // vào/ra chuỗi kép ("" trong Oracle là escape cho identifier)
      if (!inSingle && ch === '"') {
        if (inDouble && i + 1 < list.length && list[i + 1] === '"') {
          i++; // skip escaped ""
          continue;
        }
        inDouble = !inDouble;
        continue;
      }

      // nếu đang trong string -> bỏ qua
      if (inSingle || inDouble) continue;

      // đếm ngoặc để biết top-level
      if (ch === "(") { depth++; continue; }
      if (ch === ")") { depth = Math.max(0, depth - 1); continue; }

      // chỉ split khi gặp dấu phẩy ở mức top-level
      if (ch === "," && depth === 0) {
        const part = list.slice(start, i).trim();
        if (part) items.push(part);
        start = i + 1;
      }
    }

    const tail = list.slice(start).trim();
    if (tail) items.push(tail);
    return items;
  }


  function parseTableWithAlias(fragment) {
    fragment = fragment
      .replace(/\b(ON|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY)\b[\s\S]*$/i, "")
      .replace(/\b(INNER|LEFT|RIGHT|FULL|CROSS|OUTER)?\s*JOIN\b/i, "")
      .trim();
    const m = fragment.match(/^([A-Za-z0-9_$."@#]+)(?:\s+([A-Za-z0-9_$."@#]+))?$/);
    if (m) return { table: m[1], alias: m[2] || null };
    return { table: fragment, alias: null };
  }

  const unquote = (id) => id.replace(/^"(.*)"$/, "$1");

  function splitQualifiedIdentifier(id) {
    const t = id.trim();
    const bits = t.split(".");
    if (bits.length === 2) return { aliasOrTable: unquote(bits[0]), column: unquote(bits[1]) };
    if (bits.length === 3) return { aliasOrTable: unquote(bits[1]), column: unquote(bits[2]) };
    return { aliasOrTable: null, column: unquote(t) };
  }

  function detectAliasesInExpr(expr) {
    const aliases = new Set();
    const re = /\b([A-Za-z0-9_$."@#]+)\s*\.\s*(\*|[A-Za-z0-9_$."@#]+)/g;
    let m;
    while ((m = re.exec(expr)) !== null) {
      aliases.add(unquote(m[1]));
    }
    return [...aliases];
  }

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function replaceAliasToken(expr, aliasName, tokenLetter) {
    const a = unquote(aliasName);
    const re = new RegExp(`\\b${escapeRegExp(a)}\\s*\\.`, "g");
    return expr.replace(re, `${tokenLetter}.`);
  }

  function getJoinFieldType(joinBlock) {
    const s = joinBlock.trim().toUpperCase();
    if (/^(LEFT\s+OUTER|LEFT)\s+JOIN\b/.test(s)) return "left join";
    if (/^(RIGHT\s+OUTER|RIGHT)\s+JOIN\b/.test(s)) return "right join";
    if (/^(FULL\s+OUTER|FULL)\s+JOIN\b/.test(s)) return "full join";
    if (/^INNER\s+JOIN\b/.test(s)) return "inner join";
    if (/^CROSS\s+JOIN\b/.test(s)) return "cross join";
    if (/^NATURAL\s+JOIN\b/.test(s)) return "natural join";
    return "inner join"; // fallback 
  }

  function parseOperand(op) {
    const raw = op.trim();
    if (/\b[A-Za-z0-9_$."@#]+\s*\.\s*[A-Za-z0-9_$."@#]+\b/.test(raw)) {
      const { aliasOrTable, column } = splitQualifiedIdentifier(raw);
      return { type: "col", alias: unquote(aliasOrTable || ""), column, raw };
    }
    return { type: "lit", raw };
  }

  function parseComparison(cond) {
    const m = cond.match(/^([\s\S]+?)\s*(=|<>|!=|>=|<=|>|<)\s*([\s\S]+)$/);
    if (!m) return null;
    return { left: m[1].trim(), op: m[2], right: m[3].trim() };
  }

  function findFirstJoinIndex(fromBlock) {
    const re = /\b(?:LEFT|RIGHT|FULL|INNER|CROSS|NATURAL)\s+(?:OUTER\s+)?JOIN\b|\bJOIN\b/i;
    const m = re.exec(fromBlock);
    return m ? m.index : -1;
  }

  function splitByUnionAllTopLevel(sql) {
    const parts = [];
    let depth = 0, inSingle = false, inDouble = false;
    let i = 0, last = 0;
    const U = sql.toUpperCase();

    while (i < sql.length) {
      const ch = sql[i];

      if (!inDouble && ch === "'") {
        if (inSingle && i + 1 < sql.length && sql[i + 1] === "'") { i += 2; continue; }
        inSingle = !inSingle; i++; continue;
      }
      if (!inSingle && ch === '"') {
        if (inDouble && i + 1 < sql.length && sql[i + 1] === '"') { i += 2; continue; }
        inDouble = !inDouble; i++; continue;
      }

      if (!inSingle && !inDouble) {
        if (ch === "(") depth++;
        else if (ch === ")") depth = Math.max(0, depth - 1);

        if (depth === 0 && U.startsWith("UNION ALL", i) &&
          (i === 0 || /\W/.test(U[i - 1])) &&
          (i + 9 >= U.length || /\W/.test(U[i + 9]))) {
          parts.push(sql.slice(last, i).trim());
          i += 9;
          last = i;
          continue;
        }
      }
      i++;
    }
    parts.push(sql.slice(last).trim());
    return parts.filter(p => p.length);
  }

  function getSelectOutputName(item) {
    const s = item.trim();
    const m = s.match(/^([\s\S]*?)(?:\s+AS\s+|\s+)([A-Za-z0-9_$."@#]+)$/i);
    if (m) {
      return (m[2] || "").replace(/^"(.*)"$/, "$1");
    }
    const dot = s.match(/([A-Za-z0-9_$."@#]+)\s*$/);
    if (dot) return dot[1].replace(/^"(.*)"$/, "$1").replace(/^.*\./, "");
    return s;
  }

  function unwrapOuterParens(s) {
    let str = s.trim();
    outer: while (str.startsWith("(") && str.endsWith(")")) {
      let depth = 0;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch === "(") depth++;
        else if (ch === ")") {
          depth--;
          if (depth === 0 && i < str.length - 1) break outer;
        }
      }
      if (depth === 0) str = str.slice(1, -1).trim();
      else break;
    }
    return str;
  }

  function splitByANDTopLevelSmart(expr) {
    let parts = splitByANDTopLevel(expr);
    if (parts.length <= 1) {
      const un = unwrapOuterParens(expr);
      if (un !== expr) {
        const parts2 = splitByANDTopLevel(un);
        if (parts2.length > 1) return parts2;
      }
    }
    return parts;
  }

  function normalizeAliasABInExpr(expr, baseAlias) {
    let out = replaceAliasToken(expr, baseAlias, "A");
    const aliases = detectAliasesInExpr(expr);
    for (const al of aliases) {
      if (al !== baseAlias) out = replaceAliasToken(out, al, "B");
    }
    return out;
  }

  function extractTrailingAlias(item) {
    let m = item.match(/^[\s\S]*?(?:\s+AS\s+)([A-Za-z0-9_$."@#]+)\s*$/i);
    if (m) return { expr: item.slice(0, m.index).trim(), alias: m[1] };

    m = item.match(/^([\s\S]*?)\s+([A-Za-z0-9_$."@#]+)\s*$/);
    if (m) return { expr: m[1].trim(), alias: m[2] };

    return null;
  }

  //Sonvh ~ 20260810 ~ Chi bat "AS alias" tuong minh (khong bat alias ngam dinh, tranh nham voi bieu thuc noi chuoi ||)
  function extractAsAlias(item) {
    const m = item.match(/^([\s\S]*?)\s+AS\s+([A-Za-z0-9_$#]+|"[^"]+")\s*$/i);
    if (!m) return null;
    return { expr: m[1].trim(), alias: unquote(m[2]) };
  }

  // ----------End Helpers -------- //
  // ----------------------------- //
  // ---------- Parse ----------- //
  const rows = [];

  let raw = stripComments(sql);
  raw = removeSemicolonsOutsideQuotes(raw);
  let s = normalizeSpaces(raw);

  // ===== UNION ALL handling =====
  const unionSegs = splitByUnionAllTopLevel(s);
  if (unionSegs.length > 1) {
    const baseSeg = unionSegs[0];
    const baseSel = baseSeg.match(/\bSELECT\b([\s\S]*?)\bFROM\b/i);
    const baseFrom = baseSeg.match(/\bFROM\b([\s\S]*?)(\bWHERE\b|\bGROUP\s+BY\b|\bHAVING\b|\bORDER\s+BY\b|$)/i);
    if (baseSel && baseFrom) {
      const baseSelectList = baseSel[1].trim();
      const baseFromBlock = baseFrom[1].trim();

      const idx0 = findFirstJoinIndex(baseFromBlock);
      const basePart0 = idx0 >= 0 ? baseFromBlock.slice(0, idx0).trim() : baseFromBlock;
      const baseTbl0 = parseTableWithAlias(basePart0);
      const baseRealTable = unquote(baseTbl0.table);

      const baseCols = splitSelectItems(baseSelectList)
        .map(getSelectOutputName)
        .map(x => x.replace(/^.*\./, ""))
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

      for (let k = 1; k < unionSegs.length; k++) {
        const seg = unionSegs[k];
        const sel = seg.match(/\bSELECT\b([\s\S]*?)\bFROM\b/i);
        const frm = seg.match(/\bFROM\b([\s\S]*?)(\bWHERE\b|\bGROUP\s+BY\b|\bHAVING\b|\bORDER\s+BY\b|$)/i);
        if (!sel || !frm) continue;

        const selectList = sel[1].trim();
        const fromBlock = frm[1].trim();

        const idx = findFirstJoinIndex(fromBlock);
        const basePart = idx >= 0 ? fromBlock.slice(0, idx).trim() : fromBlock;
        const tt = parseTableWithAlias(basePart);
        const toRealTable = unquote(tt.table);

        const toCols = splitSelectItems(selectList)
          .map(getSelectOutputName)
          .map(x => x.replace(/^.*\./, ""))
          .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

        rows.push({
          field_type: "UNION ALL",
          //Sonvh ~ 20260810 ~ field_seq tang dan cho UNION ALL
          field_seq: k,
          table_from: baseRealTable,
          table_to: toRealTable,
          field_from: baseCols.join(", "),
          field_to: toCols.join(", "),
          field_formula: null
        });
      }

      return rows
    }
  }
  // ===== END UNION ALL handling =====

  const clauses = findTopLevelClauses(s);

  const selectListRaw = (clauses.fromStart >= 0)
    ? s.slice(clauses.selectListStart + "SELECT".length, clauses.selectListEnd).trim()
    : ""; // fallback

  const fromBlockRaw = (clauses.fromStart >= 0)
    ? s.slice(clauses.fromStart + "FROM".length, clauses.fromEnd).trim()
    : "";

  const whereRaw = (clauses.whereStart >= 0)
    ? s.slice(clauses.whereStart + "WHERE".length, clauses.whereEnd).trim()
    : "";

  const groupByRaw = (clauses.groupStart >= 0)
    ? s.slice(clauses.groupStart + "GROUP BY".length, clauses.groupEnd).trim()
    : "";

  const havingRaw = (clauses.havingStart >= 0)
    ? s.slice(clauses.havingStart + "HAVING".length, clauses.havingEnd).trim()
    : "";

  const orderByRaw = (clauses.orderStart >= 0)
    ? s.slice(clauses.orderStart + "ORDER BY".length, clauses.orderEnd).trim()
    : "";

  const idx = findFirstJoinIndex(fromBlockRaw);
  let basePart = fromBlockRaw, joinsPart = "";
  if (idx >= 0) {
    basePart = fromBlockRaw.slice(0, idx).trim();
    joinsPart = fromBlockRaw.slice(idx).trim();
  }

  const base = parseTableWithAlias(basePart);
  const aliasOf = {}; // alias -> real table
  if (base.alias) aliasOf[unquote(base.alias)] = unquote(base.table);
  const baseAlias = unquote(base.alias || base.table);
  const baseTable = unquote(base.table);

  (function fillAliasFromJoins() {
    let s = joinsPart, i = 0;
    while (i < s.length) {
      const jm = s.slice(i).match(/\b(INNER|LEFT|RIGHT|FULL|CROSS|OUTER)?\s*JOIN\b\s+([\s\S]*?)(\bON\b|\bJOIN\b)/i);
      if (!jm) break;
      const targetFrag = jm[2].trim().replace(/\bON\b$/i, "").trim();
      const t = parseTableWithAlias(targetFrag);
      const toAlias = unquote(t.alias || t.table);
      aliasOf[toAlias] = unquote(t.table);
      i += (jm.index || 0) + jm[0].length;
    }
  })();

  function extractJoinBlocks(joinsPart) {
    const blocks = [];
    if (!joinsPart) return blocks;

    const JOIN_START = /^(?:LEFT\s+(?:OUTER\s+)?JOIN|RIGHT\s+(?:OUTER\s+)?JOIN|FULL\s+(?:OUTER\s+)?JOIN|INNER\s+JOIN|CROSS\s+JOIN|NATURAL\s+JOIN|JOIN)\b/i;

    let i = 0, depth = 0, start = -1;

    while (i < joinsPart.length) {
      const ch = joinsPart[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);

      if (depth === 0) {
        const slice = joinsPart.slice(i);
        const m = slice.match(JOIN_START);
        if (m) {
          if (start >= 0) {
            blocks.push(joinsPart.slice(start, i).trim());
          }
          start = i;
          i += m[0].length;
          continue;
        }
      }
      i++;
    }
    if (start >= 0) blocks.push(joinsPart.slice(start).trim());
    return blocks;
  }

  const joinBlocks = extractJoinBlocks(joinsPart);
  joinBlocks.forEach((jb, jbIdx) => {
    //Sonvh ~ 20260810 ~ field_seq = vi tri bang trong JOIN
    const joinFieldSeq = jbIdx + 2;
    const fieldType = getJoinFieldType(jb).toUpperCase();

    const targetMatch = jb.match(/\bJOIN\b\s+([\s\S]*?)(?:\bON\b|$)/i);
    if (!targetMatch) return;
    const targetFrag = targetMatch[1].trim();
    const onMatch = jb.match(/\bON\b\s+([\s\S]*)$/i);
    const onExpr = onMatch ? onMatch[1].trim() : null;

    const target = parseTableWithAlias(targetFrag);
    const toAlias = unquote(target.alias || target.table);
    aliasOf[toAlias] = aliasOf[toAlias] || unquote(target.table);
    const tableTo = aliasOf[toAlias] || toAlias;

    if (!onExpr) {
      rows.push({
        field_type: fieldType,
        field_seq: joinFieldSeq,
        table_from: aliasOf[baseAlias] || baseAlias,
        table_to: tableTo,
        field_from: null,
        field_to: null,
        field_formula: null
      });
      return;
    }

    const onParts = splitByANDTopLevel(onExpr);

    const fromAliasCount = new Map();
    for (const cond of onParts) {
      const cmp = parseComparison(cond);
      if (!cmp) continue;
      const L = parseOperand(cmp.left);
      const R = parseOperand(cmp.right);
      if (L.type === "col" && R.type === "col") {
        if (L.alias && L.alias !== toAlias) fromAliasCount.set(L.alias, (fromAliasCount.get(L.alias) || 0) + 1);
        if (R.alias && R.alias !== toAlias) fromAliasCount.set(R.alias, (fromAliasCount.get(R.alias) || 0) + 1);
      }
    }
    let fromAlias = baseAlias;
    if (fromAliasCount.size) {
      fromAlias = [...fromAliasCount.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }
    const tableFrom = aliasOf[fromAlias] || fromAlias;

    for (const cond of onParts) {
      const cmp = parseComparison(cond);
      if (!cmp) {
        rows.push({
          field_type: fieldType,
          field_seq: joinFieldSeq,
          table_from: tableFrom,
          table_to: tableTo,
          field_from: null,
          field_to: null,
          field_formula: cond
        });
        continue;
      }

      const L = parseOperand(cmp.left);
      const R = parseOperand(cmp.right);

      if (L.type === "col" && R.type === "col") {
        let field_from = null, field_to = null;
        if (L.alias === fromAlias && R.alias === toAlias) {
          field_from = L.column; field_to = R.column;
        } else if (R.alias === fromAlias && L.alias === toAlias) {
          field_from = R.column; field_to = L.column;
        } else {
          field_from = L.column; field_to = R.column;
        }
        rows.push({
          field_type: fieldType,
          field_seq: joinFieldSeq,
          table_from: tableFrom,
          table_to: tableTo,
          field_from,
          field_to,
          field_formula: null
        });
        continue;
      }

      if (L.type === "col" && R.type === "lit") {
        const belongsToFrom = (L.alias === fromAlias);
        rows.push({
          field_type: fieldType,
          field_seq: joinFieldSeq,
          table_from: tableFrom,
          table_to: tableTo,
          field_from: belongsToFrom ? L.column : R.raw,
          field_to: belongsToFrom ? R.raw : L.column,
          field_formula: null
        });
        continue;
      }
      if (L.type === "lit" && R.type === "col") {
        const belongsToTo = (R.alias === toAlias);
        rows.push({
          field_type: fieldType,
          field_seq: joinFieldSeq,
          table_from: tableFrom,
          table_to: tableTo,
          field_from: belongsToTo ? L.raw : R.column,
          field_to: belongsToTo ? R.column : L.raw,
          field_formula: null
        });
        continue;
      }

      rows.push({
        field_type: fieldType,
        field_seq: joinFieldSeq,
        table_from: tableFrom,
        table_to: tableTo,
        field_from: null,
        field_to: null,
        field_formula: cond
      });
    }
  });

  // 2) WHERE
  if (whereRaw) {
    const parts = splitByANDTopLevelSmart(whereRaw);

    const groups = new Map();
    const baseOnly = [];
    const noAlias = [];

    for (const cond of parts) {
      const aliases = detectAliasesInExpr(cond);
      if (aliases.length === 0) {
        noAlias.push(cond);
        continue;
      }
      const nonBase = aliases.filter(a => a !== baseAlias);
      if (nonBase.length === 0) {
        baseOnly.push(cond);
        continue;
      }
      const owner = nonBase[0];
      if (!groups.has(owner)) groups.set(owner, []);
      groups.get(owner).push(cond);
    }

    let primaryAlias = null;
    if (groups.size) {
      primaryAlias = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0][0];
    }

    for (const [aliasKey, conds] of groups.entries()) {
      const normalized = conds.map(c => normalizeAliasABInExpr(c, baseAlias));
      if (aliasKey === primaryAlias && baseOnly.length) {
        normalized.push(...baseOnly.map(c => normalizeAliasABInExpr(c, baseAlias)));
        baseOnly.length = 0;
      }
      rows.push({
        field_type: "WHERE",
        table_from: baseTable,
        table_to: aliasOf[aliasKey] || aliasKey,
        field_from: null,
        field_to: null,
        field_formula: normalized.join(" AND ")
      });
    }

    if (baseOnly.length) {
      rows.push({
        field_type: "WHERE",
        table_from: baseTable,
        table_to: null,
        field_from: null,
        field_to: null,
        field_formula: baseOnly.map(c => normalizeAliasABInExpr(c, baseAlias)).join(" AND ")
      });
    }

    if (noAlias.length) {
      rows.push({
        field_type: "WHERE",
        table_from: baseTable,
        table_to: null,
        field_from: null,
        field_to: null,
        field_formula: noAlias.join(" AND ")
      });
    }
  }


  // ================== SELECT ==================
  if (selectListRaw) {
    const items = splitSelectItems(selectListRaw);

    const acc = new Map();
    const multiRows = [];

    const keyOf = (toAliasOrNull) => (toAliasOrNull ? (aliasOf[toAliasOrNull] || toAliasOrNull) : '__BASE__');
    const pushToGroup = (toAliasOrNull, expr) => {
      const key = keyOf(toAliasOrNull);
      const toTable = toAliasOrNull ? (aliasOf[toAliasOrNull] || toAliasOrNull) : null;
      //Sonvh ~ 20260810 ~ Tach "AS alias" truoc khi chuan hoa, luu rieng de gan FIELD_ALIAS
      const asInfo = extractAsAlias(expr);
      const rawExpr = asInfo ? asInfo.expr : expr;
      const norm = normalizeAliasABInExpr(rawExpr, baseAlias); // base -> A., others -> B.
      if (!acc.has(key)) acc.set(key, { toTable, exprs: [], aliases: [] });
      acc.get(key).exprs.push(norm);
      acc.get(key).aliases.push(asInfo ? asInfo.alias : null);
    };

    for (const item of items) {
      const aliases = detectAliasesInExpr(item);

      if (aliases.length === 0) {
        pushToGroup(null, item);
        continue;
      }

      if (aliases.length === 1) {
        const a = aliases[0];
        if (a === baseAlias) pushToGroup(null, item);
        else pushToGroup(a, item);
        continue;
      }

      const nonBase = aliases.filter(a => a !== baseAlias);

      if (nonBase.length === 1) {
        pushToGroup(nonBase[0], item);
      } else {
        const uniqueTables = [...new Set(nonBase.map(a => aliasOf[a] || a))];
        const asInfo = extractAsAlias(item);
        multiRows.push({
          toTables: uniqueTables.join(', '),
          expr: asInfo ? asInfo.expr : item,
          alias: asInfo ? asInfo.alias : null
        });
      }
    }

    //Sonvh ~ 20260810 ~ field_seq tang dan cho SELECT
    let selectFieldSeq = 0;

    for (const [, g] of acc) {
      const uniq = [];
      const seen = new Set();
      for (const e of g.exprs) {
        const t = String(e).trim();
        if (!t || seen.has(t)) continue;
        seen.add(t); uniq.push(t);
      }
      selectFieldSeq++;
      //Sonvh ~ 20260810 ~ FIELD_ALIAS chi gan khi dong dai dien dung 1 cot (khop dieu kien engine: FIELD_FORMULA khong co dau phay)
      const fieldAlias = g.exprs.length === 1 ? g.aliases[0] : null;
      rows.push({
        field_type: 'SUM',
        field_seq: selectFieldSeq,
        field_alias: fieldAlias,
        table_from: baseTable,
        table_to: g.toTable,
        field_from: null,
        field_to: null,
        field_formula: uniq.join(', ')
      });
    }

    for (const r of multiRows) {
      selectFieldSeq++;
      rows.push({
        field_type: 'SUM',
        field_seq: selectFieldSeq,
        field_alias: r.alias || null,
        table_from: null,
        table_to: null,
        field_from: null,
        field_to: null,
        field_formula: r.expr
      });
    }
  }

  // ===== GROUP BY =====
  if (groupByRaw) {
    const items = splitSelectItems(groupByRaw);

    const otherTables = new Set();

    const normalized = items.map((expr) => {
      const aliases = detectAliasesInExpr(expr);

      let out = replaceAliasToken(expr, baseAlias, "A");

      for (const al of aliases) {
        if (al !== baseAlias) {
          out = replaceAliasToken(out, al, "B");
          const real = aliasOf[al] || al;
          otherTables.add(real);
        }
      }
      return out;
    });

    rows.push({
      field_type: "GROUP BY",
      table_from: baseTable,
      table_to: otherTables.size ? Array.from(otherTables).join(", ") : null,
      field_from: null,
      field_to: null,
      field_formula: normalized.join(", ")
    });
  }

  if (havingRaw) {
    splitByANDTopLevel(havingRaw).forEach((cond) => {
      rows.push({ field_type: "HAVING", table_from: null, table_to: null, field_from: null, field_to: null, field_formula: cond });
    });
  }
  if (orderByRaw) {
    splitSelectItems(orderByRaw).forEach((o) => {
      rows.push({ field_type: "ORDER BY", table_from: null, table_to: null, field_from: null, field_to: null, field_formula: o });
    });
  }

  return rows;
}


/**
 * @param {Array<Object>|Array<Array>} data 
 * @param {string} filename 
 * @param {string} delimiter 
 */
function downloadCSV(data, filename = "data.csv", delimiter = ",") {
  if (!Array.isArray(data) || data.length === 0) {
    console.warn("Dữ liệu trống.");
    return;
  }

  const isArrayOfObjects = !Array.isArray(data[0]);
  let rows = [];
  if (isArrayOfObjects) {
    const headerSet = new Set();
    data.forEach(obj => Object.keys(obj).forEach(k => headerSet.add(k)));
    const headers = Array.from(headerSet);
    rows.push(headers);

    data.forEach(obj => {
      rows.push(headers.map(h => obj[h] ?? ""));
    });
  } else {
    rows = data;
  }

  const esc = (v) => {
    const s = String(v ?? "");
    if (s.includes('"') || s.includes("\n") || s.includes(delimiter)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const csv = rows.map(r => r.map(esc).join(delimiter)).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });

  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadXLSX(data, filename = "data.xlsx", sheetName = "Sheet1") {
  if (!Array.isArray(data) || data.length === 0) {
    console.warn("Dữ liệu trống.");
    return;
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([]);

  if (Array.isArray(data[0])) {
    XLSX.utils.sheet_add_aoa(ws, data, { origin: "B1" });
  } else {
    const headerSet = new Set();
    data.forEach(row => Object.keys(row).forEach(k => headerSet.add(k)));
    const headers = Array.from(headerSet);

    XLSX.utils.sheet_add_aoa(ws, [headers], { origin: "B1" });
    XLSX.utils.sheet_add_json(ws, data, {
      origin: "B2",
      header: headers,
      skipHeader: true
    });
  }

  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  // Add metadata to workbook
  wb.Props = {
    Title: "Demo Export File",
    Subject: "Xuất dữ liệu bằng SheetJS",
    Author: "lync",
    Company: "VNPT",
    Category: "Report",
    Keywords: "Excel,Export,SheetJS",
    Comments: "File này được tạo tự động bằng code JS",
    LastAuthor: "lync",
    CreatedDate: new Date()
  };

  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

function showData(final_arr) {

  const columns = Object.keys(final_arr[0]).map(k => ({ title: k, field: k }));
  gTableIDE = new Tabulator("#divTableList002", {
    layout: "fitDataFill",
    placeholder: "No Data Available",
    pagination: "local",
    paginationSize: 50,
    paginationSizeSelector: [3, 6, 8, 20, 50, 100, 500, 1000],
    movableColumns: true,
    paginationCounter: "rows",
    history: true,
    columns: columns,

    data: final_arr,
    columnDefaults: {
      tooltip: true,
      maxWidth: 500,
    },
    validationMode: "highlight",
  });
}


function timestampTz(tz = 'Asia/Bangkok') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());

  const get = t => parts.find(p => p.type === t)?.value.padStart(2, '0');
  const y = get('year'), m = get('month'), d = get('day');
  const hh = get('hour'), mm = get('minute'), ss = get('second');

  return `${y}${m}${d}_${hh}h${mm}p${ss}`; // YYYYMMDD_HHMMSS
}


function genParamFile() {

  let code;
  const restrictedKeywords = [
    "INSERT",
    "UPDATE",
    "DELETE",
    "MERGE",
    "CALL",
    "EXPLAIN PLAN",
    "LOCK TABLE",
    "CREATE",
    "ALTER",
    "DROP",
    "TRUNCATE",
    "COMMENT",
    "RENAME",
  ];

  let destination_view = document.querySelector('input[data-field="destination_view"]').value;
  let purpose_code = document.querySelector('input[data-field="purpose_code"]').value;

  if (destination_view.length == 0) {
    const dialog = document.getElementById('desCheckDialog');
    dialog.showModal();
    return;
  }

  if (purpose_code.length == 0) {
    const dialog = document.getElementById('ppcodeCheckDialog');
    dialog.showModal();
    return;
  }

  if (codeMirrorInstance) {
    code = codeMirrorInstance.getValue();
    if (code.trim() === "") {
      const dialog = document.getElementById('sqlCheckDialog');
      dialog.showModal();
      return;
    }

    let sqlTextE1 = codeMirrorInstance.getValue().trim();
    let sqlTextE = sqlTextE1
      .split("\n")
      .filter((line) => line.trim() !== "")
      .join("\n");

    const cleanedText = code.replace(/;/g, "");
    code = cleanedText.trim();

    let words = code.split(" ");
    for (let word of words) {
      if (restrictedKeywords.includes(word.toUpperCase())) {
        const dialog = document.getElementById('keyworkCheckDialog');
        dialog.showModal();
        return false;
      }
    }

    arr = parseSQLToRows(code);

    final_arr = arr.map(item => ({
      PURPOSE_CODE: purpose_code.toUpperCase(),
      SOURCE_DATA: 'DATAGOV',
      //Sonvh ~ 20260810 ~ field_seq da tinh san, khong hardcode null
      FIELD_SEQ: item.field_seq != null ? String(item.field_seq) : null,
      FIELD_TYPE: item.field_type,
      //Sonvh ~ 20260810 ~ FIELD_ALIAS tach tu "SELECT ... AS alias" trong parseSQLToRows
      FIELD_ALIAS: item.field_alias || null,
      FIELD_DESC: null,
      TABLE_FROM: item.table_from,
      TABLE_TO: item.table_to,
      FIELD_FROM: item.field_from,
      FIELD_TO: item.field_to,
      FIELD_FORMULA: item.field_formula,
      STATUS: null,
      DESTINATION_VIEW: destination_view.toUpperCase()
    }));

    showData(final_arr)
    // downloadCSV(final_arr, "Tham_so_engine_tinh_toan.csv");
    const fname = `Tham_so_engine_tinh_toan_${timestampTz()}.xlsx`;
	
	//TuanBA~VNPT~AddDescriptionRow~20251117~BEGIN
	final_arr.unshift({
      PURPOSE_CODE: "purpose code",
      SOURCE_DATA: 'source data',
      FIELD_SEQ: "fioeld seq",
      FIELD_TYPE: "field type",
      FIELD_ALIAS: "field alias",
      FIELD_DESC: "field desc",
      TABLE_FROM: "table from",
      TABLE_TO: "table to",
      FIELD_FROM: "field from",
      FIELD_TO: "field to",
      FIELD_FORMULA: "field formula",
      STATUS: "status",
      DESTINATION_VIEW: "destination view"
    });
	//TuanBA~VNPT~AddDescriptionRow~20251117~END
	
    downloadXLSX(final_arr, fname);
  }
}

//Sonvh ~ 20260809 ~ Bien tam cho preview/import Tham So
var gParamFileRows = null;
var gParamFilePreviewTable = null;

//Sonvh ~ 20260809 ~ Sinh dong tham so CALCMAP001 tu SQL
function fnBuildParamRows(pSql, pPurposeCode, pDestinationView) {
  var restrictedKeywords = [
    "INSERT", "UPDATE", "DELETE", "MERGE", "CALL", "EXPLAIN PLAN",
    "LOCK TABLE", "CREATE", "ALTER", "DROP", "TRUNCATE", "COMMENT", "RENAME",
  ];

  var cleanedText = pSql.replace(/;/g, "");
  var code = cleanedText.trim();

  var words = code.split(" ");
  for (var w = 0; w < words.length; w++) {
    if (restrictedKeywords.includes(words[w].toUpperCase())) {
      return { ok: false, error: "keyword" };
    }
  }

  var arr = parseSQLToRows(code);
  var rows = arr.map(function (item) {
    return {
      PURPOSE_CODE: pPurposeCode.toUpperCase(),
      SOURCE_DATA: "DATAGOV",
      //Sonvh ~ 20260810 ~ field_seq da tinh san trong parseSQLToRows
      FIELD_SEQ: item.field_seq != null ? String(item.field_seq) : null,
      FIELD_TYPE: item.field_type,
      //Sonvh ~ 20260810 ~ FIELD_ALIAS tach tu "SELECT ... AS alias" trong parseSQLToRows
      FIELD_ALIAS: item.field_alias || null,
      FIELD_DESC: null,
      TABLE_FROM: item.table_from,
      TABLE_TO: item.table_to,
      FIELD_FROM: item.field_from,
      FIELD_TO: item.field_to,
      FIELD_FORMULA: item.field_formula,
      STATUS: null,
      DESTINATION_VIEW: pDestinationView.toUpperCase(),
      CREATED_USER: gAllObj["VarLists"]["UserName"],
    };
  });

  return { ok: true, rows: rows };
}

//Sonvh ~ 20260809 ~ Mo popup nhap Purpose Code/Destination View
function fnOpenParamFile() {
  if (codeMirrorInstance) {
    var code = codeMirrorInstance.getValue().trim();
    if (code === "") {
      document.getElementById("sqlCheckDialog").showModal();
      return;
    }
  }
  document.getElementById("paramFile_purpose_code").value = "";
  document.getElementById("paramFile_destination_view").value = "";
  document.getElementById("paramFileInputDialog").showModal();
}

//Sonvh ~ 20260810 ~ Loading khi check PURPOSE_CODE ton tai
function fnSetGenParamFileLoading(pIsLoading) {
  var btnGen = document.getElementById("btnGenParamFile");
  var btnCancel = document.getElementById("btnCancelGenParamFile");
  var loadingBox = document.getElementById("paramFileGenLoading");
  if (btnGen) btnGen.disabled = pIsLoading;
  if (btnCancel) btnCancel.disabled = pIsLoading;
  if (loadingBox) loadingBox.style.display = pIsLoading ? "block" : "none";
}

//Sonvh ~ 20260809 ~ Sinh + validate tham so tu SQL, check ton tai truoc khi preview
function fnGenParamFile() {
  var purposeCode = document.getElementById("paramFile_purpose_code").value.trim().toUpperCase();
  var destinationView = document.getElementById("paramFile_destination_view").value.trim();

  if (purposeCode === "") {
    document.getElementById("ppcodeCheckDialog").showModal();
    return;
  }
  if (destinationView === "") {
    document.getElementById("desCheckDialog").showModal();
    return;
  }

  var code = codeMirrorInstance.getValue().trim();
  var built = fnBuildParamRows(code, purposeCode, destinationView);
  if (!built.ok) {
    document.getElementById("keyworkCheckDialog").showModal();
    return;
  }
  if (built.rows.length === 0) {
    document.getElementById("keyworkCheckDialog").showModal();
    return;
  }

  var validate = fnValidateCalcMapRows(built.rows);
  if (!validate.ok) {
    gParamFileOverwriteMode = false;
    gParamFileOldRowIds = [];
    fnShowParamFilePreview(built.rows, false, validate.message);
    return;
  }

  fnCheckParamFileExists(purposeCode, built.rows);
}

//Sonvh ~ 20260810 ~ Ve preview, dung chung cho them moi/ghi de
function fnShowParamFilePreview(rows, isValid, errorMessage) {
  var errBox = document.getElementById("paramFilePreviewError");
  if (!isValid) {
    errBox.style.display = "block";
    errBox.innerText = "⚠️ " + errorMessage;
    gParamFileRows = null;
  } else {
    errBox.style.display = "none";
    errBox.innerText = "";
    gParamFileRows = rows;
  }

  var btnConfirm = document.getElementById("btnConfirmImportParamFile");
  btnConfirm.disabled = !isValid;
  btnConfirm.style.opacity = isValid ? "1" : "0.5";
  btnConfirm.innerText = gParamFileOverwriteMode
    ? "Ghi đè vào Quy tắc tính toán"
    : "Import vào Quy tắc tính toán";

  document.getElementById("paramFileInputDialog").close();
  //Sonvh ~ 20260810 ~ Mo dialog truoc khi khoi tao Tabulator
  document.getElementById("paramFilePreviewDialog").showModal();

  var columns = Object.keys(rows[0]).map(function (k) {
    return { title: k, field: k };
  });
  if (gParamFilePreviewTable) {
    gParamFilePreviewTable.setColumns(columns);
    gParamFilePreviewTable.setData(rows);
  } else {
    gParamFilePreviewTable = new Tabulator("#paramFilePreviewTable", {
      layout: "fitDataFill",
      placeholder: "No Data Available",
      columns: columns,
      data: rows,
    });
  }
}

//Sonvh ~ 20260810 ~ Dong preview + reset trang thai ghi de
function fnCancelParamFilePreview() {
  document.getElementById("paramFilePreviewDialog").close();
  gParamFileRows = null;
  gParamFileOverwriteMode = false;
  gParamFileOldRowIds = [];
}

//Sonvh ~ 20260809 ~ Co dang cho phan hoi Import khong
var gParamFileImportInFlight = false;
//Sonvh ~ 20260810 ~ Timeout id, huy khi da co phan hoi
var gParamFileImportTimeoutId = null;

//Sonvh ~ 20260810 ~ Loading khi Import: doi luon chu tren nut
function fnSetParamFileImportLoading(pIsLoading) {
  var btnConfirm = document.getElementById("btnConfirmImportParamFile");
  var btnCancel = document.getElementById("btnCancelImportParamFile");
  if (btnConfirm) {
    btnConfirm.disabled = pIsLoading;
    btnConfirm.innerText = pIsLoading
      ? "⏳ Đang import..."
      : gParamFileOverwriteMode
      ? "Ghi đè vào Quy tắc tính toán"
      : "Import vào Quy tắc tính toán";
  }
  if (btnCancel) btnCancel.disabled = pIsLoading;
}

//Sonvh ~ 20260810 ~ Trang thai check PURPOSE_CODE ton tai (ghi de)
var gParamFileCheckExistInFlight = false;
var gParamFileCheckExistTimeoutId = null;
//Sonvh ~ 20260810 ~ Rows cho ket qua check, dung lai khi hien preview
var gParamFilePendingRows = null;
//Sonvh ~ 20260810 ~ Che do ghi de + ROWID cu se bi xoa
var gParamFileOverwriteMode = false;
var gParamFileOldRowIds = [];

//Sonvh ~ 20260810 ~ Query check PURPOSE_CODE ton tai (kem ROWID)
function fnCheckParamFileExists(pPurposeCode, pRows) {
  gParamFilePendingRows = pRows;
  var safeCode = String(pPurposeCode).replace(/'/g, "''");

  var l_JsonAction = {
    Select: "SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM PARATB_ENGINE_CALCMAP001 A ",
    Where: "WHERE (PURPOSE_CODE = '" + safeCode + "')",
    OrderBy: " ",
    GroupBy: " ",
    Having: " ",
    Paging: " OFFSET 0 ROWS FETCH NEXT 500 ROWS ONLY ",
  };
  var l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: "PARATB_ENGINE_CALCMAP001",
    SpecialMission: "CheckParamFileExists",
    SpecialMessage: {},
    SocketId: socket.id,
  };
  var l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: { UserData: l_JsonUser, ActionArray: [l_JsonAction] },
  };

  fnSetGenParamFileLoading(true);
  gParamFileCheckExistInFlight = true;
  socket.emit("DataIn", l_JsonFinal);

  //Sonvh ~ 20260810 ~ Timeout 30s neu server ko phan hoi
  gParamFileCheckExistTimeoutId = setTimeout(function () {
    if (gParamFileCheckExistInFlight) {
      gParamFileCheckExistInFlight = false;
      gParamFilePendingRows = null;
      fnSetGenParamFileLoading(false);
      toastr.error(
        "Không nhận được phản hồi khi kiểm tra dữ liệu tồn tại. Vui lòng thử lại."
      );
    }
  }, 30000);
}

//Sonvh ~ 20260810 ~ Xu ly phan hoi check ton tai
function fnHandleCheckParamFileExistsResponse(data) {
  //Sonvh ~ 20260810 ~ TAM THOI: log debug, go bo sau
  console.log("[DEBUG CheckParamFileExists] raw response:", JSON.stringify(data));

  if (gParamFileCheckExistTimeoutId) {
    clearTimeout(gParamFileCheckExistTimeoutId);
    gParamFileCheckExistTimeoutId = null;
  }
  fnSetGenParamFileLoading(false);

  var rows = gParamFilePendingRows;
  if (!rows) return;

  var l_DataArr =
    (data["Data"] && data["Data"][0] && data["Data"][0]["Data"]) || [];

  if (!l_DataArr.length) {
    gParamFilePendingRows = null;
    gParamFileOverwriteMode = false;
    gParamFileOldRowIds = [];
    fnShowParamFilePreview(rows, true, null);
    return;
  }

  gParamFileOldRowIds = l_DataArr
    .map(function (r) {
      return r["0"];
    })
    .filter(Boolean);
  document.getElementById("paramFileExistCount").innerText = gParamFileOldRowIds.length;
  document.getElementById("paramFileInputDialog").close();
  document.getElementById("paramFileExistDialog").showModal();
  // gParamFilePendingRows giu nguyen, se dung khi bam Ghi de hoac bi xoa khi bam Huy
}

//Sonvh ~ 20260810 ~ Huy ghi de
function fnCancelParamFileOverwrite() {
  document.getElementById("paramFileExistDialog").close();
  gParamFilePendingRows = null;
  gParamFileOldRowIds = [];
}

//Sonvh ~ 20260810 ~ Xac nhan ghi de
function fnConfirmParamFileOverwrite() {
  document.getElementById("paramFileExistDialog").close();
  gParamFileOverwriteMode = true;
  var rows = gParamFilePendingRows;
  gParamFilePendingRows = null;
  fnShowParamFilePreview(rows, true, null);
}

//Sonvh ~ 20260809 ~ Tim menu class cua 1 bang
function fnFindMenuClassForTable(pTableName) {
  var menuTable =
    gAllObj["UserPrivileges"] &&
    gAllObj["UserPrivileges"]["GetUserMenu"] &&
    gAllObj["UserPrivileges"]["GetUserMenu"]["MenuTable"];
  if (!menuTable) return null;
  for (var cls in menuTable) {
    if (menuTable[cls]["MyTable"] === pTableName) {
      return cls;
    }
  }
  return null;
}

//Sonvh ~ 20260809 ~ Emit INSERT truc tiep qua socket, khong can mo man hinh
function fnSubmitParamFileInsert(pRows) {
  var TABLE = "PARATB_ENGINE_CALCMAP001";
  var fieldIndex =
    gAllObj["UserPrivileges"] &&
    gAllObj["UserPrivileges"]["GetUserField"] &&
    gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"] &&
    gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][TABLE];

  if (!fieldIndex) {
    toastr.error(
      "Chưa tải được metadata của bảng Quy tắc tính toán (GetUserField). Vui lòng tải lại trang rồi thử lại."
    );
    return;
  }

  var l_FinalInsert = {};
  pRows.forEach(function (row, idx) {
    var data = {};
    Object.keys(row).forEach(function (fieldName) {
      var pos = fieldIndex[fieldName];
      if (pos) {
        data[pos] = row[fieldName];
      }
    });
    l_FinalInsert[idx] = { Data: data };
  });

  //Sonvh ~ 20260810 ~ Ghi de: gop DELETE ROWID cu + INSERT moi
  var l_FinalDelete = {};
  if (gParamFileOverwriteMode && gParamFileOldRowIds.length) {
    gParamFileOldRowIds.forEach(function (rowid, idx) {
      l_FinalDelete[idx] = { Data: rowid };
    });
  }

  var l_JsonAction = [{ INSERT: l_FinalInsert, DELETE: l_FinalDelete, UPDATE: {}, APPROVE: {} }];

  var menuClass = fnFindMenuClassForTable(TABLE) || "";
  var l_Status = "N";
  var menuObj =
    gAllObj["UserPrivileges"]["GetUserMenu"] &&
    gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"];
  if (menuObj && menuObj[menuClass] && menuObj[menuClass]["MyStatus"]) {
    l_Status = menuObj[menuClass]["MyStatus"];
  }

  var l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "UPDATE",
    TableName: TABLE,
    SpecialMission: "No",
    SpecialMessage: {},
    SpecialMenuItem: menuClass,
    SpecialMenuStatus: "",
    SpecialMenuType: l_Status,
    SocketId: socket.id,
    KeyLockView: typeof key_lock !== "undefined" ? key_lock : "",
  };

  var l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: l_JsonAction,
      TransferToTable: false,
    },
  };

  gParamFileImportInFlight = true;
  socket.emit("DataIn", l_JsonFinal);

  //Sonvh ~ 20260810 ~ Timeout 30s neu server ko phan hoi
  gParamFileImportTimeoutId = setTimeout(function () {
    if (gParamFileImportInFlight) {
      gParamFileImportInFlight = false;
      fnSetParamFileImportLoading(false);
      toastr.error(
        "Không nhận được phản hồi từ server sau 30s. Vui lòng kiểm tra lại kết nối rồi thử Import lại."
      );
    }
  }, 30000);
}

//Sonvh ~ 20260809 ~ Xu ly phan hoi Import, toast loi ORA-2000x
function fnHandleParamFileImportResponse(data) {
  if (gParamFileImportTimeoutId) {
    clearTimeout(gParamFileImportTimeoutId);
    gParamFileImportTimeoutId = null;
  }
  fnSetParamFileImportLoading(false);

  var l_DataArr = data["Data"];
  var errorMsg = null;
  if (l_DataArr && l_DataArr.length > 0) {
    var l_MainObj = l_DataArr[0];
    if (
      l_MainObj &&
      l_MainObj.hasOwnProperty("SpecialMessage") &&
      l_MainObj["SpecialMessage"]["Error"]
    ) {
      errorMsg = JSON.stringify(l_MainObj["SpecialMessage"]["Error"]);
    }
  }

  if (errorMsg && errorMsg.includes("ORA-20001")) {
    toastr.error(
      "Import thất bại: giá trị DESTINATION_VIEW đã tồn tại với PURPOSE_CODE khác!"
    );
    return;
  }
  if (errorMsg) {
    toastr.error("Import thất bại: " + errorMsg);
    return;
  }

  //Sonvh ~ 20260810 ~ Toast phan biet them moi/ghi de
  toastr.success(
    gParamFileOverwriteMode
      ? "Đã ghi đè thành công vào Quy tắc tính toán!"
      : "Đã tham số thành công vào Quy tắc tính toán!"
  );
  document.getElementById("paramFilePreviewDialog").close();
  gParamFileRows = null;
  gParamFileOverwriteMode = false;
  gParamFileOldRowIds = [];
}

//Sonvh ~ 20260810 ~ Xac nhan Import, chan bam nhieu lan
function fnConfirmImportParamFile() {
  if (gParamFileImportInFlight) {
    return;
  }
  if (!gParamFileRows || gParamFileRows.length === 0) {
    return;
  }
  fnSetParamFileImportLoading(true);
  fnSubmitParamFileInsert(gParamFileRows);
}
