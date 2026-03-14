import React, { useRef, useEffect, useState, useCallback } from 'react';
import Editor from "@monaco-editor/react";
import type { OnMount } from "@monaco-editor/react";
import { systemApi } from '../api/request';

interface ColumnInfo {
  name: string;
  type: string;
  nullable: boolean;
}

interface TableInfo {
  name: string;
  columns: ColumnInfo[];
}

interface SqlEditorProps {
  value: string;
  onChange: (value: string | undefined) => void;
  readOnly?: boolean;
  height?: string;
  onValidate?: (errors: Array<{ line: number; column: number; message: string; severity: 'error' | 'warning' }>) => void;
}

const SqlEditor: React.FC<SqlEditorProps> = ({
  value,
  onChange,
  readOnly = false,
  height = '400px',
  onValidate
}) => {
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<any>(null);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<Array<{ line: number; column: number; message: string; severity: 'error' | 'warning' }>>([]);

  // 加载表结构数据
  useEffect(() => {
    const loadTables = async () => {
      try {
        const { data } = await systemApi.getTables();
        setTables(data.tables || []);
      } catch (error) {
        console.error('Failed to load tables:', error);
        // 使用默认示例数据
        setTables([
          { name: 'orders', columns: [
            { name: 'order_id', type: 'bigint', nullable: false },
            { name: 'customer_id', type: 'bigint', nullable: true },
            { name: 'order_date', type: 'timestamp', nullable: true },
            { name: 'total_amount', type: 'decimal', nullable: true },
            { name: 'status', type: 'varchar', nullable: true }
          ]},
          { name: 'customers', columns: [
            { name: 'customer_id', type: 'bigint', nullable: false },
            { name: 'name', type: 'varchar', nullable: true },
            { name: 'email', type: 'varchar', nullable: true },
            { name: 'created_at', type: 'timestamp', nullable: true }
          ]},
          { name: 'products', columns: [
            { name: 'product_id', type: 'bigint', nullable: false },
            { name: 'name', type: 'varchar', nullable: true },
            { name: 'price', type: 'decimal', nullable: true },
            { name: 'category', type: 'varchar', nullable: true }
          ]},
          { name: 'lineitem', columns: [
            { name: 'order_id', type: 'bigint', nullable: false },
            { name: 'product_id', type: 'bigint', nullable: false },
            { name: 'quantity', type: 'int', nullable: true },
            { name: 'unit_price', type: 'decimal', nullable: true }
          ]}
        ]);
      } finally {
        setLoading(false);
      }
    };
    loadTables();
  }, []);

  // 验证 SQL 并显示错误/警告
  const validateSql = useCallback(async (editor: any, monaco: any) => {
    const model = editor.getModel();
    if (!model) return;

    const code = model.getValue();
    const markers: any[] = [];

    if (!code.trim()) {
      monaco.editor.setModelMarkers(model, 'sql-validator', markers);
      setErrors([]);
      if (onValidate) onValidate([]);
      return;
    }

    // 首先进行本地快速验证（前端即时反馈）
    const lines = code.split('\n');

    // 1. 检查基本语法错误（本地即时验证）
    lines.forEach((line, index) => {
      const lineNum = index + 1;
      const trimmed = line.trim().toUpperCase();

      // 检查不匹配的括号
      const openParens = (line.match(/\(/g) || []).length;
      const closeParens = (line.match(/\)/g) || []).length;
      if (openParens !== closeParens) {
        markers.push({
          severity: monaco.MarkerSeverity.Error,
          message: '括号不匹配',
          startLineNumber: lineNum,
          startColumn: line.length + 1,
          endLineNumber: lineNum,
          endColumn: line.length + 2
        });
      }

      // 检查 SELECT without FROM (警告) - 只检查第一行且整个SQL没有FROM时才报警告
      if (index === 0 && trimmed.startsWith('SELECT') && !code.toUpperCase().includes('FROM')) {
        markers.push({
          severity: monaco.MarkerSeverity.Warning,
          message: 'SELECT 语句通常需要 FROM 子句',
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: 1,
          endColumn: 10
        });
      }

      // 检查不存在的表名
      if (trimmed.startsWith('FROM') || trimmed.includes(' JOIN ')) {
        const fromMatch = line.match(/FROM\s+(\w+)/i);
        const joinMatch = line.match(/JOIN\s+(\w+)/i);

        if (fromMatch) {
          const tableName = fromMatch[1].toLowerCase();
          if (!tables.find(t => t.name.toLowerCase() === tableName)) {
            markers.push({
              severity: monaco.MarkerSeverity.Error,
              message: `表 "${fromMatch[1]}" 不存在`,
              startLineNumber: lineNum,
              startColumn: fromMatch.index! + 1,
              endLineNumber: lineNum,
              endColumn: fromMatch.index! + fromMatch[1].length + 1
            });
          }
        }

        if (joinMatch) {
          const tableName = joinMatch[1].toLowerCase();
          if (!tables.find(t => t.name.toLowerCase() === tableName)) {
            markers.push({
              severity: monaco.MarkerSeverity.Error,
              message: `表 "${joinMatch[1]}" 不存在`,
              startLineNumber: lineNum,
              startColumn: joinMatch.index! + 1,
              endLineNumber: lineNum,
              endColumn: joinMatch.index! + joinMatch[1].length + 1
            });
          }
        }
      }

      // 检查 WHERE/ON 子句中的字段是否存在
      if ((trimmed.includes('WHERE') || trimmed.includes('ON ')) && trimmed.includes('.')) {
        const fieldMatches = line.match(/(\w+)\.(\w+)/g);
        if (fieldMatches) {
          fieldMatches.forEach(match => {
            const [tableName, fieldName] = match.split('.');
            const table = tables.find(t => t.name.toLowerCase() === tableName.toLowerCase());
            if (table) {
              const hasField = table.columns.some(c => c.name.toLowerCase() === fieldName.toLowerCase());
              if (!hasField) {
                const matchIndex = line.indexOf(match);
                markers.push({
                  severity: monaco.MarkerSeverity.Error,
                  message: `表 "${tableName}" 中不存在字段 "${fieldName}"`,
                  startLineNumber: lineNum,
                  startColumn: matchIndex + 1,
                  endLineNumber: lineNum,
                  endColumn: matchIndex + match.length + 1
                });
              }
            }
          });
        }
      }
    });

    // 2. 检查 SELECT 字段是否存在于表中
    const selectMatch = code.match(/SELECT\s+(.+?)\s+FROM/i);
    if (selectMatch && tables.length > 0) {
      const selectPart = selectMatch[1];
      const fromMatch = code.match(/FROM\s+(\w+)/i);
      if (fromMatch) {
        const tableName = fromMatch[1];
        const table = tables.find(t => t.name.toLowerCase() === tableName.toLowerCase());
        if (table && selectPart !== '*') {
          const fields = selectPart.split(',').map(f => f.trim());
          fields.forEach(field => {
            const fieldName = field.split(' ').pop();
            if (fieldName && fieldName !== '*') {
              const hasField = table.columns.some(c => c.name.toLowerCase() === fieldName.toLowerCase());
              if (!hasField) {
                const fieldLine = lines.findIndex(l => l.includes(fieldName));
                if (fieldLine >= 0) {
                  markers.push({
                    severity: monaco.MarkerSeverity.Error,
                    message: `字段 "${fieldName}" 在表 "${tableName}" 中不存在`,
                    startLineNumber: fieldLine + 1,
                    startColumn: lines[fieldLine].indexOf(fieldName) + 1,
                    endLineNumber: fieldLine + 1,
                    endColumn: lines[fieldLine].indexOf(fieldName) + fieldName.length + 1
                  });
                }
              }
            }
          });
        }
      }
    }

    // 3. 调用后端进行深度验证（SQL 语法、数据库对象存在性等）
    try {
      const { data } = await systemApi.validateSql(code);
      // 将后端返回的错误转换为 Monaco 标记
      data.errors.forEach((err: { line: number; column: number; message: string; severity: 'error' | 'warning' }) => {
        // 避免重复添加相同的错误
        const exists = markers.some(m => m.message === err.message && m.startLineNumber === err.line);
        if (!exists) {
          markers.push({
            severity: err.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
            message: err.message,
            startLineNumber: err.line,
            startColumn: err.column,
            endLineNumber: err.line,
            endColumn: err.column + 10
          });
        }
      });
    } catch (error) {
      console.error('SQL validation failed:', error);
    }

    // 更新标记
    monaco.editor.setModelMarkers(model, 'sql-validator', markers);

    // 更新错误状态
    const errorList = markers.map(m => ({
      line: m.startLineNumber,
      column: m.startColumn,
      message: m.message,
      severity: m.severity === monaco.MarkerSeverity.Error ? 'error' as const : 'warning' as const
    }));
    setErrors(errorList);

    // 回调通知
    if (onValidate) {
      onValidate(errorList);
    }
  }, [tables, onValidate]);

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // 定义 SQL 语法高亮主题
    monaco.editor.defineTheme('my-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        // 关键字 - 亮蓝色
        { token: 'keyword', foreground: '569CD6', fontStyle: 'bold' },
        // 函数 - 黄色
        { token: 'function', foreground: 'DCDCAA' },
        // 字符串 - 橙色
        { token: 'string', foreground: 'CE9178' },
        // 数字 - 浅绿色
        { token: 'number', foreground: 'B5CEA8' },
        // 运算符 - 白色
        { token: 'operator', foreground: 'D4D4D4' },
        // 注释 - 灰色
        { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
        // 变量/标识符 - 白色
        { token: 'identifier', foreground: 'D4D4D4' },
        // 类型 - 青色
        { token: 'type', foreground: '4EC9B0' },
        // 常量 - 浅紫色
        { token: 'constant', foreground: 'C586C0' },
      ],
      colors: {
        'editor.background': '#112937',
        'editor.lineHighlightBackground': '#2d3748',
        'editorGutter.background': '#0f172a',
        'editor.selectionBackground': '#264f78',
        'editor.wordHighlightBackground': '#3a4a5e',
        'editorCursor.foreground': '#ffffff',
        'editorLineNumber.foreground': '#6b7280',
        'editorLineNumber.activeForeground': '#e5e7eb',
      },
    });
    monaco.editor.setTheme('my-dark');

    // 注册 SQL 语言的语法高亮配置
    monaco.languages.setMonarchTokensProvider('sql', {
      tokenizer: {
        root: [
          // 注释
          [/--.*$/, 'comment'],
          [/\/\*/, 'comment', '@comment'],

          // 字符串
          [/'[^']*'/, 'string'],
          [/"[^"]*"/, 'string'],

          // 数字
          [/\b\d+\.?\d*\b/, 'number'],

          // 关键字（按优先级排序）
          [
            /\b(SELECT|FROM|WHERE|AND|OR|NOT|IN|LIKE|BETWEEN|IS|ISNULL|NOTNULL|EXISTS|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|AS|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|UNION|INTERSECT|EXCEPT|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|DROP|ALTER|TABLE|INDEX|VIEW|MATERIALIZED|REFRESH|WITH|RECURSIVE|CASE|WHEN|THEN|ELSE|END|OVER|PARTITION|ROWS|RANGE|UNBOUNDED|PRECEDING|FOLLOWING|CURRENT|ROW|NULL|FIRST|LAST|DISTINCT|ALL|ASC|DESC|NULLS|FETCH|NEXT|ONLY|PERCENT|TIES|RETURNING|USING|VERBOSE|COSTS|BUFFERS|TIMING|SUMMARY|ANALYZE|EXPLAIN|FORMAT|JSON|XML|TREE|TEXT|COBASHING|INVOKER|DEFINER|SECURITY|CONSTRAINT|PRIMARY|KEY|FOREIGN|REFERENCES|UNIQUE|CHECK|DEFAULT|CHECK|ENABLE|DISABLE|REPLICA|ALWAYS|CLUSTER|INHERIT|INHERITS|LIKE|PATTERN|ESCAPE|COLLATE|CONVERT|CURRENT_DATE|CURRENT_TIME|CURRENT_TIMESTAMP|LOCALTIME|LOCALTIMESTAMP|SESSION_USER|USER|SYSTEM_USER|SYSTEM_TIME|ANY|SOME|EOH)\b/i,
            'keyword'
          ],

          // 函数
          [
            /\b(COUNT|SUM|AVG|MIN|MAX|COALESCE|NULLIF|CAST|CONVERT|TRIM|UPPER|LOWER|LENGTH|SUBSTRING|CONCAT|ROUND|FLOOR|CEIL|ABS|NOW|DATE|TIME|TIMESTAMP|EXTRACT|DATE_PART|INTERVAL|ROW_NUMBER|RANK|DENSE_RANK|NTILE|LAG|LEAD|FIRST_VALUE|LAST_VALUE|NTH_VALUE|ARRAY_AGG|STRING_AGG|JSON_AGG|JSONB_AGG|TO_JSON|TO_JSONB|JSONB_BUILD_OBJECT|ARRAY|UNNEST|GENERATE_SERIES|ARRAY_LENGTH|ARRAY_POSITION|ARRAY_REMOVE|ARRAY_REPLACE|CARDINALITY|COALESCE|GREATEST|LEAST|MAKE_DATE|MAKE_TIME|MAKE_TIMESTAMP|MAKE_INTERVAL|TO_DATE|TO_TIMESTAMP|TO_CHAR|NULLIF)\b/i,
            'function'
          ],

          // 数据类型
          [
            /\b(INT|INTEGER|BIGINT|SMALLINT|DECIMAL|NUMERIC|REAL|DOUBLE|PRECISION|FLOAT|CHAR|VARCHAR|TEXT|BOOLEAN|BOOL|DATE|TIME|TIMESTAMP|TIMESTAMPTZ|INTERVAL|BYTEA|UUID|JSON|JSONB|XML|POINT|LINE|CIRCLE|BOX|ARRAY|TSVECTOR|TSQUERY|INET|CIDR|MACADDR)\b/i,
            'type'
          ],

          // 运算符
          [/[=<>!]+/, 'operator'],
          [/[+\-*/%]/, 'operator'],
          [/&&|\|\|/, 'operator'],

          // 标识符（表名、列名）
          [/[a-zA-Z_][a-zA-Z0-9_]*/, 'identifier'],
        ],
        comment: [
          [/\*\//, 'comment', '@pop'],
          [/./, 'comment'],
        ],
      },
    });

    // 配置 SQL 语言的自动补全
    monaco.languages.setLanguageConfiguration('sql', {
      comments: {
        lineComment: '--',
        blockComment: ['/*', '*/'],
      },
      brackets: [
        ['{', '}'],
        ['[', ']'],
        ['(', ')'],
      ],
      autoClosingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
        { open: '/*', close: '*/' },
      ],
      surroundingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
      folding: {
        markers: {
          start: /^\s*--\s*#?region\b/,
          end: /^\s*--\s*#?endregion\b/,
        },
      },
    });

    // 注册 SQL 补全提供者
    monaco.languages.registerCompletionItemProvider('sql', {
      provideCompletionItems: (model: any, position: any) => {
        const word = model.getWordUntilPosition(position);
        const lineContent = model.getLineContent(position.lineNumber);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };

        const suggestions: any[] = [];

        // 1. SQL 关键字（分组显示）
        const keywordGroups = {
          '查询': ['SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'LIKE', 'BETWEEN', 'EXISTS', 'IS NULL', 'IS NOT NULL', 'DISTINCT', 'ALL'],
          '排序分组': ['ORDER BY', 'GROUP BY', 'HAVING', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'UNION', 'INTERSECT', 'EXCEPT'],
          '表连接': ['JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'OUTER JOIN', 'FULL JOIN', 'CROSS JOIN', 'ON', 'USING'],
          '聚合函数': ['COUNT', 'SUM', 'AVG', 'MAX', 'MIN', 'ARRAY_AGG', 'STRING_AGG', 'JSON_AGG', 'ROW_NUMBER', 'RANK', 'DENSE_RANK', 'NTILE', 'LAG', 'LEAD', 'FIRST_VALUE', 'LAST_VALUE', 'NTH_VALUE'],
          '其他函数': ['CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'COALESCE', 'NULLIF', 'CAST', 'CONVERT', 'EXTRACT', 'DATE_TRUNC', 'INTERVAL'],
          '数据操作': ['INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'DROP', 'ALTER', 'TABLE', 'INDEX', 'VIEW', 'MATERIALIZED VIEW', 'REFRESH', 'WITH', 'AS'],
        };

        Object.entries(keywordGroups).forEach(([group, kws]) => {
          kws.forEach(kw => {
            suggestions.push({
              label: kw,
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: kw,
              detail: group,
              range,
            });
          });
        });

        // 2. SQL 常用函数
        const functions = [
          { name: 'COUNT(*)', desc: '计数' },
          { name: 'SUM()', desc: '求和' },
          { name: 'AVG()', desc: '平均值' },
          { name: 'MAX()', desc: '最大值' },
          { name: 'MIN()', desc: '最小值' },
          { name: 'COALESCE()', desc: '返回第一个非空值' },
          { name: 'NULLIF()', desc: '空值比较' },
          { name: 'CAST()', desc: '类型转换' },
          { name: 'CONVERT()', desc: '类型转换' },
          { name: 'NOW()', desc: '当前时间' },
          { name: 'CURRENT_DATE', desc: '当前日期' },
          { name: 'CURRENT_TIMESTAMP', desc: '当前时间戳' },
          { name: 'DATE_TRUNC()', desc: '日期截断' },
          { name: 'EXTRACT()', desc: '提取日期部分' },
          { name: 'AGE()', desc: '计算年龄/间隔' },
          { name: 'ROW_NUMBER()', desc: '行号' },
          { name: 'RANK()', desc: '排名' },
          { name: 'DENSE_RANK()', desc: '密集排名' },
          { name: 'LAG()', desc: '前一行值' },
          { name: 'LEAD()', desc: '后一行值' },
          { name: 'FIRST_VALUE()', desc: '第一个值' },
          { name: 'LAST_VALUE()', desc: '最后一个值' },
          { name: 'STRING_AGG()', desc: '字符串聚合' },
          { name: 'ARRAY_AGG()', desc: '数组聚合' },
          { name: 'JSON_AGG()', desc: 'JSON 聚合' },
          { name: 'TO_CHAR()', desc: '格式化为字符串' },
          { name: 'TO_DATE()', desc: '解析日期' },
          { name: 'TO_TIMESTAMP()', desc: '解析时间戳' },
        ];

        functions.forEach(fn => {
          suggestions.push({
            label: fn.name,
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: fn.name,
            detail: fn.desc,
            documentation: fn.desc,
            range,
          });
        });

        // 3. 表名补全
        tables.forEach(table => {
          suggestions.push({
            label: table.name,
            kind: monaco.languages.CompletionItemKind.Class,
            insertText: table.name,
            detail: `表: ${table.columns.length} 个字段`,
            documentation: `字段: ${table.columns.map(c => c.name).join(', ')}`,
            range,
          });
        });

        // 4. 字段补全（根据上下文智能提示）
        // 检测当前是否在 FROM 或 JOIN 后面
        const beforeCursor = lineContent.substring(0, position.column - 1).toLowerCase();

        // 检测当前表上下文（支持多种模式）
        const tablePatterns = [
          /from\s+(\w+)/i,
          /join\s+(\w+)/i,
          /into\s+(\w+)/i,
          /update\s+(\w+)/i,
          /table\s+(\w+)/i,
        ];

        let currentTable: typeof tables[0] | null = null;
        for (const pattern of tablePatterns) {
          const match = beforeCursor.match(pattern);
          if (match) {
            currentTable = tables.find(t => t.name.toLowerCase() === match[1].toLowerCase()) || null;
            if (currentTable) break;
          }
        }

        // WHERE 子句中的字段补全
        const whereMatch = beforeCursor.match(/where\s+(\w+)\./i);
        if (whereMatch) {
          const tableName = whereMatch[1];
          const whereTable = tables.find(t => t.name.toLowerCase() === tableName.toLowerCase());
          if (whereTable) {
            whereTable.columns.forEach(col => {
              suggestions.push({
                label: col.name,
                kind: monaco.languages.CompletionItemKind.Field,
                insertText: col.name,
                detail: `${col.type}${col.nullable ? ' (可空)' : ' (非空)'}`,
                documentation: `表: ${whereTable.name}`,
                range,
              });
            });
          }
        } else if (currentTable) {
          // 在已知表上下文中补全字段
          currentTable.columns.forEach(col => {
            suggestions.push({
              label: col.name,
              kind: monaco.languages.CompletionItemKind.Field,
              insertText: col.name,
              detail: `${col.type}${col.nullable ? ' (可空)' : ' (非空)'}`,
              documentation: `表: ${currentTable!.name}`,
              range,
            });
          });
        } else {
          // 全局字段补全（所有表的字段，带表名前缀）
          tables.forEach(table => {
            table.columns.forEach(col => {
              suggestions.push({
                label: `${table.name}.${col.name}`,
                kind: monaco.languages.CompletionItemKind.Field,
                insertText: `${table.name}.${col.name}`,
                detail: `${col.type} - ${table.name}`,
                range,
              });
            });
          });
        }

        // 5. 常用代码片段
        const snippets = [
          {
            label: 'select-all',
            insertText: 'SELECT * FROM ${1:table_name} WHERE ${2:condition} LIMIT ${3:100};',
            detail: 'SELECT * FROM ...',
          },
          {
            label: 'select-count',
            insertText: 'SELECT COUNT(*) FROM ${1:table_name};',
            detail: 'SELECT COUNT(*) ...',
          },
          {
            label: 'join-tables',
            insertText: 'SELECT ${1:a.*}, ${2:b.*} \nFROM ${3:table_a} ${4:a}\nJOIN ${5:table_b} ${6:b} ON ${7:a.id = b.id}\nWHERE ${8:condition};',
            detail: 'JOIN 两张表',
          },
          {
            label: 'group-by',
            insertText: 'SELECT ${1:column}, COUNT(*) as count\nFROM ${2:table_name}\nGROUP BY ${3:column}\nORDER BY count DESC;',
            detail: 'GROUP BY + 计数',
          },
          {
            label: 'create-view',
            insertText: 'CREATE MATERIALIZED VIEW ${1:view_name} AS\nSELECT ${2:columns}\nFROM ${3:table_name}\nWHERE ${4:condition};',
            detail: '创建物化视图',
          },
          {
            label: 'insert-into',
            insertText: 'INSERT INTO ${1:table_name} (${2:columns})\nVALUES (${3:values});',
            detail: 'INSERT INTO ...',
          },
          {
            label: 'update-set',
            insertText: 'UPDATE ${1:table_name}\nSET ${2:column} = ${3:value}\nWHERE ${4:condition};',
            detail: 'UPDATE ... SET ...',
          },
          {
            label: 'delete-from',
            insertText: 'DELETE FROM ${1:table_name}\nWHERE ${2:condition};',
            detail: 'DELETE FROM ...',
          }
        ];

        snippets.forEach(snippet => {
          suggestions.push({
            label: snippet.label,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: snippet.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: snippet.detail,
            range,
          });
        });

        return { suggestions };
      },
    });

    // 监听内容变化进行验证
    let validateTimeout: ReturnType<typeof setTimeout>;
    editor.onDidChangeModelContent(() => {
      clearTimeout(validateTimeout);
      validateTimeout = setTimeout(() => {
        validateSql(editor, monaco);
      }, 500); // 500ms 防抖
    });

    // 初始验证
    setTimeout(() => validateSql(editor, monaco), 1000);
  };

  return (
    <div className="relative" style={{ height }}>
      <Editor
        height={height}
        defaultLanguage='sql'
        theme='vs-dark'
        value={value}
        onChange={onChange}
        onMount={handleEditorDidMount}
        loading={
          <div className="flex items-center justify-center h-full bg-[#112937] text-gray-400">
            {loading ? '正在加载表结构...' : '正在加载编辑器...'}
          </div>
        }
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 15,
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
          scrollBeyondLastLine: false,
          automaticLayout: true,
          lineNumbers: "on",
          roundedSelection: false,
          contextmenu: true,
          cursorBlinking: "smooth",
          padding: { top: 16, bottom: 16 },
          smoothScrolling: true,
          scrollbar: {
            vertical: 'auto',
            horizontal: 'auto',
            verticalScrollbarSize: 10,
          },
          quickSuggestions: true,
          suggestOnTriggerCharacters: true,
          acceptSuggestionOnEnter: 'on',
          tabCompletion: 'on',
          wordBasedSuggestions: 'currentDocument',
        }}
      />
      {/* 错误/警告提示面板 */}
      {errors.length > 0 && (
        <div className="absolute bottom-8 left-0 right-0 max-h-32 overflow-y-auto bg-[#1e1e1e] border-t border-gray-700 text-xs">
          {errors.map((err, idx) => (
            <div
              key={idx}
              className={`px-3 py-1.5 flex items-start gap-2 cursor-pointer hover:opacity-80 ${
                err.severity === 'error' ? 'text-red-400 bg-red-900/20' : 'text-yellow-400 bg-yellow-900/20'
              }`}
              onClick={() => {
                const editor = editorRef.current;
                if (editor) {
                  editor.revealLineInCenter(err.line);
                  editor.setPosition({ lineNumber: err.line, column: err.column });
                  editor.focus();
                }
              }}
            >
              <span className="font-medium min-w-[60px]">
                {err.severity === 'error' ? '错误' : '警告'}
              </span>
              <span className="text-gray-300">行 {err.line}:</span>
              <span className="flex-1">{err.message}</span>
            </div>
          ))}
        </div>
      )}
      {/* 底部状态栏 */}
      {!readOnly && (
        <div className="absolute bottom-0 left-0 right-0 bg-[#0f172a] text-xs text-gray-400 px-3 py-1 flex items-center justify-between">
          <span>SQL 编辑器</span>
          <span className="flex items-center gap-3">
            {errors.length > 0 && (
              <span className={`${errors.some(e => e.severity === 'error') ? 'text-red-400' : 'text-yellow-400'}`}>
                {errors.filter(e => e.severity === 'error').length} 错误, {errors.filter(e => e.severity === 'warning').length} 警告
              </span>
            )}
            <span className="text-blue-400">{tables.length}</span> 张表已加载
          </span>
        </div>
      )}
    </div>
  );
};

export default SqlEditor;
