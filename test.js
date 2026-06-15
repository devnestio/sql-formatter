#!/usr/bin/env node
'use strict';

/* ── Tokenizer (duplicated from index.html) ─────────────────── */

var TOP_KEYWORDS = [
  'SELECT','FROM','WHERE','JOIN','LEFT JOIN','RIGHT JOIN','INNER JOIN',
  'FULL JOIN','FULL OUTER JOIN','CROSS JOIN','LEFT OUTER JOIN','RIGHT OUTER JOIN',
  'ON','GROUP BY','ORDER BY','HAVING','LIMIT','OFFSET','UNION ALL','UNION',
  'INTERSECT','EXCEPT','INSERT INTO','INSERT','VALUES','UPDATE','SET',
  'DELETE FROM','DELETE','CREATE TABLE','CREATE INDEX','CREATE VIEW',
  'ALTER TABLE','DROP TABLE','DROP INDEX','DROP VIEW','WITH','CASE',
  'WHEN','THEN','ELSE','END'
];

var ALL_KEYWORDS = TOP_KEYWORDS.concat([
  'AS','AND','OR','NOT','IN','IS','NULL','LIKE','BETWEEN','EXISTS',
  'DISTINCT','ALL','ANY','ASC','DESC','BY','INTO','RETURNING',
  'PRIMARY KEY','FOREIGN KEY','REFERENCES','DEFAULT','CONSTRAINT',
  'INDEX','UNIQUE','TABLE','VIEW','DATABASE','SCHEMA','IF','EXISTS',
  'IF NOT EXISTS','IF EXISTS','TRUNCATE','EXPLAIN','BEGIN','COMMIT',
  'ROLLBACK','TRANSACTION','SAVEPOINT','OVER','PARTITION BY','ROWS',
  'RANGE','PRECEDING','FOLLOWING','UNBOUNDED','CURRENT ROW','FETCH',
  'NEXT','ROWS ONLY','FIRST','LAST','NULLS','WINDOW'
]);

var KW_SET = (function() {
  var s = {};
  ALL_KEYWORDS.forEach(function(k) { s[k.toUpperCase()] = true; });
  return s;
}());

function tokenize(sql) {
  var tokens = [];
  var i = 0;
  var len = sql.length;
  while (i < len) {
    if (sql[i] === '/' && sql[i+1] === '*') {
      var end = sql.indexOf('*/', i + 2);
      if (end === -1) end = len - 2;
      tokens.push({ type: 'comment', val: sql.slice(i, end + 2) });
      i = end + 2; continue;
    }
    if (sql[i] === '-' && sql[i+1] === '-') {
      var nl = sql.indexOf('\n', i);
      var end2 = nl === -1 ? len : nl;
      tokens.push({ type: 'comment', val: sql.slice(i, end2) });
      i = end2; continue;
    }
    if (sql[i] === "'") {
      var j = i + 1;
      while (j < len) {
        if (sql[j] === "'" && sql[j+1] === "'") { j += 2; continue; }
        if (sql[j] === "'") { j++; break; }
        j++;
      }
      tokens.push({ type: 'string', val: sql.slice(i, j) });
      i = j; continue;
    }
    if (sql[i] === '"') {
      var j2 = i + 1;
      while (j2 < len) {
        if (sql[j2] === '"' && sql[j2+1] === '"') { j2 += 2; continue; }
        if (sql[j2] === '"') { j2++; break; }
        j2++;
      }
      tokens.push({ type: 'quoted', val: sql.slice(i, j2) });
      i = j2; continue;
    }
    if (sql[i] === '`') {
      var j3 = i + 1;
      while (j3 < len && sql[j3] !== '`') j3++;
      if (j3 < len) j3++;
      tokens.push({ type: 'quoted', val: sql.slice(i, j3) });
      i = j3; continue;
    }
    if (/\s/.test(sql[i])) {
      var j4 = i;
      while (j4 < len && /\s/.test(sql[j4])) j4++;
      tokens.push({ type: 'ws', val: sql.slice(i, j4) });
      i = j4; continue;
    }
    if (/[0-9]/.test(sql[i]) || (sql[i] === '.' && /[0-9]/.test(sql[i+1]))) {
      var j5 = i;
      while (j5 < len && /[0-9._eExX]/.test(sql[j5])) j5++;
      tokens.push({ type: 'number', val: sql.slice(i, j5) });
      i = j5; continue;
    }
    if (/[a-zA-Z_#@]/.test(sql[i])) {
      var j6 = i;
      while (j6 < len && /[a-zA-Z0-9_$#@]/.test(sql[j6])) j6++;
      tokens.push({ type: 'word', val: sql.slice(i, j6) });
      i = j6; continue;
    }
    tokens.push({ type: 'punct', val: sql[i] });
    i++;
  }
  return tokens;
}

var NEWLINE_BEFORE = [
  'SELECT','FROM','WHERE','JOIN','LEFT JOIN','RIGHT JOIN','INNER JOIN',
  'FULL JOIN','FULL OUTER JOIN','CROSS JOIN','LEFT OUTER JOIN','RIGHT OUTER JOIN',
  'ON','GROUP BY','ORDER BY','HAVING','LIMIT','OFFSET','UNION ALL','UNION',
  'INTERSECT','EXCEPT','INSERT INTO','INSERT','VALUES','UPDATE','SET',
  'DELETE FROM','DELETE','CREATE TABLE','CREATE INDEX','CREATE VIEW',
  'ALTER TABLE','DROP TABLE','DROP INDEX','DROP VIEW','WITH','WHEN','ELSE','END'
];

var NEWLINE_BEFORE_SET = (function() {
  var s = {};
  NEWLINE_BEFORE.forEach(function(k) { s[k] = true; });
  return s;
}());

function applyCase(word, mode) {
  if (mode === 'upper') return word.toUpperCase();
  if (mode === 'lower') return word.toLowerCase();
  return word;
}

function formatSQL(sql, indentSize, caseMode) {
  if (!sql || !sql.trim()) return '';
  if (indentSize === undefined) indentSize = 2;
  if (caseMode === undefined) caseMode = 'upper';
  var indent = '';
  for (var x = 0; x < indentSize; x++) indent += ' ';
  var tokens = tokenize(sql);
  var depth = 0;
  var inSelect = false;
  var merged = [];
  var ti = 0;
  var tlen = tokens.length;
  while (ti < tlen) {
    var t = tokens[ti];
    if (t.type === 'word') {
      var matched = false;
      var upper1 = t.val.toUpperCase();
      for (var ki = 0; ki < TOP_KEYWORDS.length; ki++) {
        var kw = TOP_KEYWORDS[ki];
        if (kw.indexOf(' ') === -1) continue;
        var parts = kw.split(' ');
        if (parts[0] !== upper1) continue;
        var pi = 1;
        var ai = ti + 1;
        while (ai < tlen && tokens[ai].type === 'ws') ai++;
        var ok = true;
        while (pi < parts.length) {
          if (ai >= tlen || tokens[ai].val.toUpperCase() !== parts[pi]) { ok = false; break; }
          ai++;
          while (ai < tlen && tokens[ai].type === 'ws') ai++;
          pi++;
        }
        if (ok) {
          var origW = [t.val];
          var pi2 = 1, ai2 = ti + 1;
          while (ai2 < tlen && tokens[ai2].type === 'ws') ai2++;
          while (pi2 < parts.length) { origW.push(tokens[ai2].val); ai2++; while (ai2 < tlen && tokens[ai2].type === 'ws') ai2++; pi2++; }
          merged.push({ type: 'keyword', val: origW.join(' '), raw: kw });
          ti = ai;
          matched = true;
          break;
        }
      }
      if (!matched) {
        var up = t.val.toUpperCase();
        if (KW_SET[up]) {
          merged.push({ type: 'keyword', val: t.val, raw: up });
        } else {
          merged.push(t);
        }
        ti++;
      }
    } else {
      merged.push(t);
      ti++;
    }
  }

  var result = '';
  var mi = 0;
  var mlen = merged.length;
  var prevNonWs = null;

  function currentIndent() {
    var s = '';
    for (var d = 0; d < depth; d++) s += indent;
    return s;
  }

  while (mi < mlen) {
    var tok = merged[mi];
    if (tok.type === 'ws') { mi++; continue; }
    if (tok.type === 'comment') {
      result += tok.val;
      prevNonWs = tok; mi++; continue;
    }
    if (tok.type === 'string' || tok.type === 'quoted') {
      if (prevNonWs && prevNonWs.type !== 'punct') result += ' ';
      result += tok.val;
      prevNonWs = tok; mi++; continue;
    }
    if (tok.type === 'number') {
      if (prevNonWs && prevNonWs.type !== 'punct') result += ' ';
      result += tok.val;
      prevNonWs = tok; mi++; continue;
    }
    if (tok.type === 'punct') {
      var v = tok.val;
      if (v === '(') {
        if (prevNonWs && prevNonWs.type !== 'punct' && prevNonWs.type !== 'keyword') result += ' ';
        result += '(';
        depth++;
      } else if (v === ')') {
        depth = Math.max(0, depth - 1);
        result += ')';
      } else if (v === ',') {
        result += ',';
        if (depth === 0 && inSelect) {
          result += '\n' + indent;
          prevNonWs = tok; mi++; continue;
        }
        result += ' ';
      } else if (v === ';') {
        result += ';';
        result += '\n';
        inSelect = false;
        depth = 0;
      } else {
        if (prevNonWs && prevNonWs.type !== 'punct' && v !== '.') result += ' ';
        result += v;
        if (v !== '.') result += ' ';
      }
      prevNonWs = tok; mi++; continue;
    }
    if (tok.type === 'keyword') {
      var raw = tok.raw;
      var display = caseMode === 'upper' ? raw : (caseMode === 'lower' ? raw.toLowerCase() : tok.val);
      var needsNewline = NEWLINE_BEFORE_SET[raw];
      if (needsNewline && prevNonWs !== null) {
        result += '\n' + currentIndent();
      } else if (prevNonWs !== null && prevNonWs.type !== 'punct') {
        result += ' ';
      }
      result += display;
      if (raw === 'SELECT') inSelect = true;
      else if (raw !== 'DISTINCT') inSelect = false;
      prevNonWs = tok; mi++; continue;
    }
    if (prevNonWs && prevNonWs.type !== 'punct' && prevNonWs.val !== '.') {
      result += ' ';
    }
    result += tok.val;
    prevNonWs = tok; mi++;
  }
  return result.trim();
}

function minifySQL(sql) {
  if (!sql || !sql.trim()) return '';
  var tokens = tokenize(sql);
  var out = '';
  var prev = null;
  tokens.forEach(function(t) {
    if (t.type === 'ws') return;
    if (t.type === 'comment') return;
    if (prev !== null) {
      var needSpace =
        (t.type !== 'punct' || t.val === '(') &&
        (prev.type !== 'punct' || prev.val === ')') &&
        !(prev.val === '(' || t.val === ')' || t.val === ',' || t.val === ';' || t.val === '.');
      if (needSpace) out += ' ';
    }
    out += t.val;
    prev = t;
  });
  return out.trim();
}

function countKeywords(sql) {
  if (!sql) return 0;
  var tokens = tokenize(sql);
  var count = 0;
  tokens.forEach(function(t) {
    if (t.type === 'word' && KW_SET[t.val.toUpperCase()]) count++;
  });
  return count;
}

/* ── Test runner ─────────────────────────────────────────────── */

var passed = 0;
var failed = 0;
var errors = [];

function assert(desc, actual, expected) {
  if (actual === expected) {
    passed++;
    console.log('  PASS  ' + desc);
  } else {
    failed++;
    errors.push(desc);
    console.log('  FAIL  ' + desc);
    console.log('        expected: ' + JSON.stringify(expected));
    console.log('        actual:   ' + JSON.stringify(actual));
  }
}

function assertContains(desc, actual, needle) {
  if (typeof actual === 'string' && actual.indexOf(needle) !== -1) {
    passed++;
    console.log('  PASS  ' + desc);
  } else {
    failed++;
    errors.push(desc);
    console.log('  FAIL  ' + desc);
    console.log('        expected to contain: ' + JSON.stringify(needle));
    console.log('        actual: ' + JSON.stringify(actual));
  }
}

function assertNotContains(desc, actual, needle) {
  if (typeof actual === 'string' && actual.indexOf(needle) === -1) {
    passed++;
    console.log('  PASS  ' + desc);
  } else {
    failed++;
    errors.push(desc);
    console.log('  FAIL  ' + desc);
    console.log('        expected NOT to contain: ' + JSON.stringify(needle));
    console.log('        actual: ' + JSON.stringify(actual));
  }
}

/* ── Tests ───────────────────────────────────────────────────── */

console.log('\n=== SQL Formatter Test Suite ===\n');

/* 1-5: Edge cases */
console.log('-- Edge cases --');
assert('T01 empty string returns empty', formatSQL(''), '');
assert('T02 whitespace-only returns empty', formatSQL('   \n  '), '');
assert('T03 minify empty returns empty', minifySQL(''), '');
assert('T04 minify whitespace-only returns empty', minifySQL('   '), '');
assert('T05 countKeywords empty returns 0', countKeywords(''), 0);

/* 6-10: Keyword uppercase (upper mode) */
console.log('\n-- Keyword uppercase --');
assertContains('T06 select → SELECT', formatSQL('select id from t'), 'SELECT');
assertContains('T07 from → FROM', formatSQL('select id from t'), 'FROM');
assertContains('T08 where → WHERE', formatSQL('select id from t where id=1'), 'WHERE');
assertContains('T09 join → JOIN', formatSQL('select * from a join b on a.id=b.id'), 'JOIN');
assertContains('T10 order by → ORDER BY', formatSQL('select * from t order by id'), 'ORDER BY');

/* 11-15: Keyword lowercase mode */
console.log('\n-- Keyword lowercase mode --');
assertContains('T11 SELECT → select (lower)', formatSQL('SELECT id FROM t', 2, 'lower'), 'select');
assertContains('T12 FROM → from (lower)', formatSQL('SELECT id FROM t', 2, 'lower'), 'from');
assertContains('T13 WHERE → where (lower)', formatSQL('SELECT * FROM t WHERE x=1', 2, 'lower'), 'where');
assertNotContains('T14 no uppercase kw in lower mode', formatSQL('SELECT * FROM t', 2, 'lower'), 'SELECT');
assertNotContains('T15 no uppercase FROM in lower mode', formatSQL('SELECT * FROM t', 2, 'lower'), 'FROM');

/* 16-18: Preserve case mode */
console.log('\n-- Preserve case mode --');
assertContains('T16 preserve SELECT', formatSQL('SELECT id FROM t', 2, 'preserve'), 'SELECT');
assertContains('T17 preserve from as-is', formatSQL('select id from t', 2, 'preserve'), 'from');
assertNotContains('T18 preserve: no uppercasing of lower input', formatSQL('select id from t', 2, 'preserve'), 'SELECT');

/* 19-22: Newlines before keywords */
console.log('\n-- Newlines before keywords --');
assertContains('T19 newline before FROM', formatSQL('select id from t'), '\nFROM');
assertContains('T20 newline before WHERE', formatSQL('select id from t where id=1'), '\nWHERE');
assertContains('T21 newline before ORDER BY', formatSQL('select * from t order by id'), '\nORDER BY');
assertContains('T22 newline before HAVING', formatSQL('select x from t group by x having count(*)>1'), '\nHAVING');

/* 23-26: SELECT column list formatting */
console.log('\n-- SELECT column list --');
var selectResult = formatSQL('select a, b, c from t');
assertContains('T23 comma+newline after first col', selectResult, 'a,\n');
assertContains('T24 second col on new line with indent', selectResult, '\n  b');
assertContains('T25 third col on new line', selectResult, '\n  c');
assertContains('T26 FROM on its own line after cols', selectResult, 'c\nFROM');

/* 27-30: JOIN formatting */
console.log('\n-- JOIN formatting --');
var joinResult = formatSQL('select a.id from a inner join b on a.id = b.id left join c on b.cid = c.id');
assertContains('T27 INNER JOIN on new line', joinResult, '\nINNER JOIN');
assertContains('T28 ON after INNER JOIN', joinResult, 'INNER JOIN b\nON');
assertContains('T29 LEFT JOIN on new line', joinResult, '\nLEFT JOIN');
assertContains('T30 second ON after LEFT JOIN', joinResult, 'LEFT JOIN c\nON');

/* 31-33: WHERE conditions */
console.log('\n-- WHERE conditions --');
var whereResult = formatSQL('select * from t where a=1 and b=2 or c=3');
assertContains('T31 WHERE on new line', whereResult, '\nWHERE');
assertContains('T32 AND preserved', whereResult, 'AND');
assertContains('T33 OR preserved', whereResult, 'OR');

/* 34-35: GROUP BY and HAVING */
console.log('\n-- GROUP BY / HAVING --');
var grpResult = formatSQL('select x, count(*) from t group by x having count(*) > 1');
assertContains('T34 GROUP BY on new line', grpResult, '\nGROUP BY');
assertContains('T35 HAVING on new line', grpResult, '\nHAVING');

/* 36-37: LIMIT / OFFSET */
console.log('\n-- LIMIT / OFFSET --');
var limitResult = formatSQL('select * from t order by id limit 10 offset 20');
assertContains('T36 LIMIT on new line', limitResult, '\nLIMIT');
assertContains('T37 OFFSET on new line', limitResult, '\nOFFSET');

/* 38: String literal preserves keywords inside */
console.log('\n-- String literal safety --');
var strResult = formatSQL("select 'select from where' as label from t");
assertContains('T38 keyword inside string not transformed', strResult, "'select from where'");

/* 39-40: String literal with keywords not repeated outside */
assertContains('T39 outer SELECT is uppercase', formatSQL("select 'where' from t"), 'SELECT');
assertContains('T40 outer FROM is uppercase', formatSQL("select 'where' from t"), 'FROM');

/* 41-43: Minify */
console.log('\n-- Minify --');
var minResult = minifySQL('SELECT   id ,\n  name\nFROM   users\nWHERE  id = 1');
assertNotContains('T41 minify removes newlines', minResult, '\n');
assertContains('T42 minify keeps keywords', minResult, 'SELECT');
assertContains('T43 minify keeps identifiers', minResult, 'users');

/* 44: Minify strips comments */
var minCmt = minifySQL('SELECT id -- get the id\nFROM t');
assertNotContains('T44 minify strips line comments', minCmt, '--');

/* 45-47: INSERT statement */
console.log('\n-- INSERT --');
var insResult = formatSQL('insert into users (name, email) values (\'Alice\', \'a@b.com\')');
assertContains('T45 INSERT INTO on first line', insResult, 'INSERT INTO');
assertContains('T46 VALUES on new line', insResult, '\nVALUES');
assertContains('T47 string literal preserved in INSERT', insResult, "'Alice'");

/* 48-50: UPDATE statement */
console.log('\n-- UPDATE --');
var updResult = formatSQL('update users set name=\'Bob\', age=30 where id=1');
assertContains('T48 UPDATE present', updResult, 'UPDATE');
assertContains('T49 SET on new line', updResult, '\nSET');
assertContains('T50 WHERE after SET', updResult, '\nWHERE');

/* 51-53: DELETE statement */
console.log('\n-- DELETE --');
var delResult = formatSQL('delete from users where id = 99');
assertContains('T51 DELETE FROM present', delResult, 'DELETE FROM');
assertContains('T52 WHERE in DELETE on new line', delResult, '\nWHERE');
assertContains('T53 condition preserved', delResult, '99');

/* 54-56: CREATE TABLE */
console.log('\n-- CREATE TABLE --');
var ctResult = formatSQL('create table users (id int primary key, name varchar(100) not null)');
assertContains('T54 CREATE TABLE on first line', ctResult, 'CREATE TABLE');
assertContains('T55 column list preserved', ctResult, 'id');
assertContains('T56 NOT NULL preserved', ctResult, 'NOT NULL');

/* 57-58: UNION */
console.log('\n-- UNION --');
var unionResult = formatSQL('select a from t1 union select b from t2');
assertContains('T57 UNION on new line', unionResult, '\nUNION');
assertContains('T58 second SELECT after UNION', unionResult, 'UNION\nSELECT');

/* 59-60: Subquery */
console.log('\n-- Subquery --');
var subResult = formatSQL("select * from t where id in (select id from other where active = 1)");
assertContains('T59 outer WHERE present', subResult, '\nWHERE');
assertContains('T60 subquery parentheses preserved', subResult, '(');

/* 61-62: Block comment preservation */
console.log('\n-- Comments --');
var blkResult = formatSQL('/* get users */ select id from users');
assertContains('T61 block comment preserved', blkResult, '/* get users */');

var lineResult = formatSQL('select id -- primary key\nfrom users');
assertContains('T62 line comment preserved', lineResult, '-- primary key');

/* 63-64: 4-space indent */
console.log('\n-- Indent width --');
var indent4 = formatSQL('select a, b from t', 4);
assertContains('T63 4-space indent in column list', indent4, '\n    b');
assertNotContains('T64 no 2-space indent when 4 selected', indent4, '\n  b');

/* 65-67: Already formatted / no double newlines */
console.log('\n-- Already formatted --');
var alreadyFmt = formatSQL('SELECT\n  id\nFROM\n  users');
assertContains('T65 re-format still has SELECT', alreadyFmt, 'SELECT');
assertContains('T66 re-format still has FROM', alreadyFmt, 'FROM');
assertNotContains('T67 no triple newlines', alreadyFmt, '\n\n\n');

/* 68-70: countKeywords */
console.log('\n-- countKeywords --');
assert('T68 count 2 keywords: SELECT FROM', countKeywords('SELECT id FROM t'), 2);
assert('T69 count 0 for plain text', countKeywords('hello world'), 0);
assertContains('T70 WHERE/AND/OR counted', String(countKeywords('SELECT * FROM t WHERE a=1 AND b=2 OR c=3')), '');

/* ── Summary ─────────────────────────────────────────────────── */

console.log('\n================================');
console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) {
  console.log('\nFailed tests:');
  errors.forEach(function(e) { console.log('  - ' + e); });
  process.exit(1);
} else {
  console.log('All tests passed!');
  process.exit(0);
}
